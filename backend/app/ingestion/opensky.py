"""OpenSky Network flight data ingestion worker."""

import asyncio
import json
import uuid
import logging
from datetime import datetime, timezone
import httpx
from app.core.redis_client import (
    get_redis,
    CHANNEL_FLIGHTS,
    publish_system_log,
    write_worker_heartbeat,
)
from app.ingestion.scoring import compute_anomaly_severity

logger = logging.getLogger(__name__)

OPENSKY_URL = "https://opensky-network.org/api/states/all"
POLL_INTERVAL = 900  # 15 minutes (conservative for rate limits)

# In-memory state tracking
prev_states: dict[str, dict] = {}
miss_count: dict[str, int] = {}

# Ocean bounding boxes for ADS-B blackout detection
OCEAN_BOXES = [
    {"name": "Atlantic", "lat_min": 10, "lat_max": 50, "lon_min": -60, "lon_max": -10},
    {"name": "Indian", "lat_min": -30, "lat_max": 20, "lon_min": 50, "lon_max": 100},
    {"name": "Pacific", "lat_min": -20, "lat_max": 40, "lon_min": 120, "lon_max": 180},
]


def is_over_ocean(lat: float, lon: float) -> bool:
    for box in OCEAN_BOXES:
        if box["lat_min"] <= lat <= box["lat_max"] and box["lon_min"] <= lon <= box["lon_max"]:
            return True
    return False


async def run_forever():
    """Main loop: poll OpenSky, detect anomalies, publish signals."""
    logger.info("OpenSky ingestion worker starting")
    await publish_system_log("OpenSky", "system", "OpenSky ingestion worker starting")
    redis = await get_redis()

    # Cache to avoid redundant calls
    async with httpx.AsyncClient(timeout=30.0) as client:
        while True:
            try:
                resp = await client.get(OPENSKY_URL)
                if resp.status_code == 200:
                    data = resp.json()
                    states = data.get("states", []) or []
                    published = await process_states(states, redis)
                    await write_worker_heartbeat(
                        worker="flight",
                        status="active",
                        last_signal_count=published,
                        meta={"aircraft_tracked": len(states)},
                    )
                elif resp.status_code == 429:
                    logger.warning("OpenSky rate limited, backing off 5 minutes")
                    await write_worker_heartbeat(
                        worker="flight",
                        status="throttled",
                        last_signal_count=0,
                        last_error="opensky_429",
                        meta={"backoff_seconds": 300},
                    )
                    await asyncio.sleep(300)
                    continue
                else:
                    logger.warning(f"OpenSky returned {resp.status_code}")
                    await write_worker_heartbeat(
                        worker="flight",
                        status="error",
                        last_signal_count=0,
                        last_error=f"opensky_{resp.status_code}",
                    )
            except Exception as e:
                logger.error(f"OpenSky poll error: {e}")
                await write_worker_heartbeat(
                    worker="flight",
                    status="error",
                    last_signal_count=0,
                    last_error=str(e)[:200],
                )

            await asyncio.sleep(POLL_INTERVAL)


async def process_states(states: list, redis):
    """Process aircraft state vectors and detect anomalies."""
    current_callsigns = set()
    anomalies = []

    for sv in states:
        if sv is None or len(sv) < 11:
            continue

        callsign = (sv[1] or "").strip()
        if not callsign:
            continue

        lon = sv[5]
        lat = sv[6]
        velocity = sv[9]
        heading = sv[10]
        on_ground = sv[8]

        if on_ground or lat is None or lon is None:
            continue

        current_callsigns.add(callsign)
        anomaly_type = None
        heading_delta = 0

        # Check heading change
        if callsign in prev_states and heading is not None:
            prev_heading = prev_states[callsign].get("heading")
            if prev_heading is not None:
                heading_delta = abs(heading - prev_heading)
                if heading_delta > 180:
                    heading_delta = 360 - heading_delta
                if heading_delta > 45:
                    anomaly_type = "heading_change"

        # Check velocity anomalies
        if velocity is not None:
            if velocity > 300:
                anomaly_type = "velocity_spike"
            elif velocity < 20 and lat is not None:
                # Need altitude check but OpenSky doesn't always provide it
                anomaly_type = "low_velocity_at_altitude"

        if anomaly_type:
            severity = await compute_anomaly_severity(lat, lon, event_weight=heading_delta / 45 if heading_delta > 0 else 1.0)
            if severity > 0.05:
                anomalies.append({
                    "id": str(uuid.uuid4()),
                    "domain": "flight",
                    "lat": lat,
                    "lon": lon,
                    "severity": round(severity, 3),
                    "confidence": round(min(0.95, 0.5 + heading_delta / 90) if heading_delta > 0 else 0.7, 2),
                    "raw_data": {
                        "callsign": callsign,
                        "velocity_ms": velocity,
                        "heading_delta": round(heading_delta, 1),
                        "anomaly_type": anomaly_type,
                    },
                    "created_at": datetime.now(timezone.utc).isoformat(),
                })

        # Update previous state
        prev_states[callsign] = {"lat": lat, "lon": lon, "heading": heading, "velocity": velocity}

    # Check for ADS-B blackouts (missing aircraft)
    for cs, state in list(prev_states.items()):
        if cs not in current_callsigns and is_over_ocean(state.get("lat", 0), state.get("lon", 0)):
            miss_count[cs] = miss_count.get(cs, 0) + 1
            if miss_count[cs] >= 3:
                severity = await compute_anomaly_severity(state["lat"], state["lon"], event_weight=2.0)
                if severity > 0.05:
                    anomalies.append({
                        "id": str(uuid.uuid4()),
                        "domain": "flight",
                        "lat": state["lat"],
                        "lon": state["lon"],
                        "severity": round(severity, 3),
                        "confidence": 0.6,
                        "raw_data": {
                            "callsign": cs,
                            "anomaly_type": "adsb_blackout",
                            "consecutive_misses": miss_count[cs],
                        },
                        "created_at": datetime.now(timezone.utc).isoformat(),
                    })
        else:
            miss_count.pop(cs, None)

    # Publish anomalies
    for anomaly in anomalies:
        await redis.publish(CHANNEL_FLIGHTS, json.dumps(anomaly))

    if anomalies:
        logger.info(f"OpenSky: published {len(anomalies)} flight anomalies")
        await publish_system_log("OpenSky", "info", f"INGESTING OpenSky Network — {len(current_callsigns)} aircraft tracked, {len(anomalies)} anomalies published")

    return len(anomalies)
