"""AISStream maritime vessel tracking ingestion worker."""

import asyncio
import json
import uuid
import logging
from datetime import datetime, timezone
from collections import defaultdict
import websockets
from app.core.config import settings
from app.core.redis_client import (
    get_redis,
    CHANNEL_MARITIME,
    publish_system_log,
    write_worker_heartbeat,
)
from app.ingestion.scoring import compute_anomaly_severity, grid_cell_key

logger = logging.getLogger(__name__)

# Strategic chokepoint bounding boxes
CHOKEPOINTS = {
    "Strait of Hormuz": {"lat_min": 25.5, "lat_max": 27.0, "lon_min": 55.5, "lon_max": 57.0},
    "Strait of Malacca": {"lat_min": 0.5, "lat_max": 4.0, "lon_min": 99.0, "lon_max": 104.5},
    "Bab el-Mandeb": {"lat_min": 12.0, "lat_max": 13.5, "lon_min": 42.5, "lon_max": 44.0},
    "English Channel": {"lat_min": 49.5, "lat_max": 51.5, "lon_min": -2.0, "lon_max": 2.0},
    "Strait of Gibraltar": {"lat_min": 35.5, "lat_max": 36.5, "lon_min": -6.0, "lon_max": -5.0},
    "Suez Canal": {"lat_min": 29.5, "lat_max": 31.5, "lon_min": 32.0, "lon_max": 33.0},
    "Taiwan Strait": {"lat_min": 23.0, "lat_max": 26.0, "lon_min": 117.0, "lon_max": 121.0},
}

# Vessel type codes for tankers/cargo
HEAVY_VESSEL_TYPES = set(range(70, 90))

vessel_history: dict[str, list[dict]] = {}
vessel_grid_counts: dict[str, int] = defaultdict(int)


def is_in_chokepoint(lat: float, lon: float) -> str | None:
    for name, box in CHOKEPOINTS.items():
        if box["lat_min"] <= lat <= box["lat_max"] and box["lon_min"] <= lon <= box["lon_max"]:
            return name
    return None


async def run_forever():
    """Main loop: connect to AISStream WebSocket, detect anomalies."""
    logger.info("AISStream ingestion worker starting")
    await publish_system_log("AISStream", "system", "AISStream maritime ingestion worker starting")

    if not settings.aisstream_api_key:
        logger.error("=" * 60)
        logger.error("MARITIME AGENT DISABLED: No AISStream API key configured!")
        logger.error("Get a free key at https://aisstream.io and add to .env")
        logger.error("=" * 60)
        while True:
            await write_worker_heartbeat(
                worker="maritime",
                status="offline",
                last_signal_count=0,
                last_error="missing_aisstream_api_key",
            )
            await asyncio.sleep(3600)

    redis = await get_redis()

    while True:
        try:
            await connect_and_process(redis)
        except Exception as e:
            logger.error(f"AISStream connection error: {e}")
            await write_worker_heartbeat(
                worker="maritime",
                status="error",
                last_signal_count=0,
                last_error=str(e)[:200],
            )
            await asyncio.sleep(30)


async def connect_and_process(redis):
    """Connect to AISStream and process position reports."""
    uri = "wss://stream.aisstream.io/v0/stream"
    subscription = {
        "APIKey": settings.aisstream_api_key,
        "BoundingBoxes": [[[-90, -180], [90, 180]]],
        "FilterMessageTypes": ["PositionReport"],
    }

    async with websockets.connect(uri, ping_interval=20) as ws:
        await ws.send(json.dumps(subscription))
        logger.info("Connected to AISStream")
        await write_worker_heartbeat(
            worker="maritime",
            status="active",
            last_signal_count=0,
            meta={"stream": "connected"},
        )

        async for raw_msg in ws:
            try:
                msg = json.loads(raw_msg)
                await process_position_report(msg, redis)
            except json.JSONDecodeError:
                continue
            except Exception as e:
                logger.error(f"AIS message processing error: {e}")


async def process_position_report(msg: dict, redis):
    """Process a single AIS position report for anomalies."""
    meta = msg.get("MetaData", {})
    position = msg.get("Message", {}).get("PositionReport", {})

    if not position:
        return

    mmsi = str(meta.get("MMSI", ""))
    if not mmsi:
        return

    lat = position.get("Latitude")
    lon = position.get("Longitude")
    sog = position.get("Sog", 0)  # Speed over ground in knots
    cog = position.get("Cog", 0)  # Course over ground

    if lat is None or lon is None:
        return
    if abs(lat) < 0.01 and abs(lon) < 0.01:
        return

    now = datetime.now(timezone.utc)

    # Track vessel history
    if mmsi not in vessel_history:
        vessel_history[mmsi] = []
    vessel_history[mmsi].append({
        "lat": lat, "lon": lon, "sog": sog, "cog": cog,
        "time": now.isoformat(),
    })
    vessel_history[mmsi] = vessel_history[mmsi][-10:]  # Keep last 10

    # Update grid counts for clustering detection
    cell = grid_cell_key(lat, lon)
    vessel_grid_counts[cell] = vessel_grid_counts.get(cell, 0) + 1

    anomaly_type = None
    anomaly_detail = {}

    # Check impossible maneuver: >30 knots for heavy vessel
    ship_type = meta.get("ShipType", 0) or 0
    if ship_type in HEAVY_VESSEL_TYPES and sog > 30:
        anomaly_type = "impossible_maneuver"
        anomaly_detail = {"sog": sog, "ship_type": ship_type}

    # Check unusual clustering (>15 stationary in 50km grid)
    if vessel_grid_counts.get(cell, 0) > 15 and sog < 2:
        anomaly_type = "unusual_clustering"
        anomaly_detail = {"grid_cell": cell, "vessel_count": vessel_grid_counts[cell]}

    # Check chokepoint presence with high speed
    chokepoint = is_in_chokepoint(lat, lon)
    if chokepoint and sog > 25 and ship_type in HEAVY_VESSEL_TYPES:
        anomaly_type = "chokepoint_anomaly"
        anomaly_detail = {"chokepoint": chokepoint, "sog": sog}

    if anomaly_type:
        severity = await compute_anomaly_severity(lat, lon, event_weight=sog / 15 if sog > 0 else 1.0)
        if severity > 0.05:
            signal = {
                "id": str(uuid.uuid4()),
                "domain": "maritime",
                "lat": round(lat, 4),
                "lon": round(lon, 4),
                "severity": round(severity, 3),
                "confidence": 0.75,
                "raw_data": {
                    "mmsi": mmsi,
                    "anomaly_type": anomaly_type,
                    **anomaly_detail,
                },
                "created_at": now.isoformat(),
            }
            await redis.publish(CHANNEL_MARITIME, json.dumps(signal))
            logger.info(f"Maritime anomaly: {anomaly_type} at {lat:.2f},{lon:.2f}")
            await publish_system_log("MaritimeAgent", "alert", f"Maritime anomaly: {anomaly_type} at {lat:.2f},{lon:.2f}")
            await write_worker_heartbeat(
                worker="maritime",
                status="active",
                last_signal_count=1,
                meta={"anomaly_type": anomaly_type},
            )

    # Track last-seen for blackout detection in Redis
    if chokepoint:
        await redis.setex(f"vigil:ais_lastseen:{mmsi}", 6 * 3600, json.dumps({
            "lat": lat, "lon": lon, "chokepoint": chokepoint,
            "time": now.isoformat(),
        }))
