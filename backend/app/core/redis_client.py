import json
from datetime import datetime, timezone
import redis.asyncio as aioredis
from app.core.config import settings

_redis: aioredis.Redis | None = None


async def get_redis() -> aioredis.Redis:
    global _redis
    if _redis is None:
        _redis = aioredis.from_url(settings.redis_url, decode_responses=True)
    return _redis


# Redis channel names
CHANNEL_FLIGHTS = "vigil:flights"
CHANNEL_NEWS = "vigil:news"
CHANNEL_MARITIME = "vigil:maritime"
CHANNEL_FINANCE = "vigil:finance"
CHANNEL_SOCIAL = "vigil:social"
CHANNEL_AGENTS = "vigil:agent_runs"
CHANNEL_CONVERGENCE = "vigil:convergence"
CHANNEL_SYSTEM_LOGS = "vigil:system_logs"
WORKER_HEARTBEAT_PREFIX = "vigil:heartbeat:"

# Redis key patterns for rolling baselines
BASELINE_KEY = "vigil:baseline:{grid_cell}"


async def publish_system_log(
    source: str,
    level: str,
    message: str,
) -> None:
    """Publish a structured log to the system_logs channel for Terminal View."""
    try:
        r = await get_redis()
        payload = {
            "type": "system_log",
            "timestamp": datetime.now(timezone.utc).strftime("%H:%M:%S"),
            "source": source,
            "level": level,
            "message": message,
        }
        await r.publish(CHANNEL_SYSTEM_LOGS, json.dumps(payload))
    except Exception:
        pass  # Never let logging break the caller


async def write_worker_heartbeat(
    worker: str,
    status: str,
    last_signal_count: int = 0,
    last_error: str | None = None,
    meta: dict | None = None,
) -> None:
    """Write a worker heartbeat snapshot to Redis for health dashboards."""
    try:
        r = await get_redis()
        payload = {
            "worker": worker,
            "status": status,
            "last_poll": datetime.now(timezone.utc).isoformat(),
            "last_signal_count": last_signal_count,
            "last_error": last_error,
            "meta": meta or {},
        }
        await r.setex(f"{WORKER_HEARTBEAT_PREFIX}{worker}", 3600, json.dumps(payload))
    except Exception:
        pass


async def get_worker_heartbeats() -> dict[str, dict]:
    """Return all known worker heartbeats keyed by worker name."""
    r = await get_redis()
    out: dict[str, dict] = {}
    for worker in ["flight", "news", "maritime", "finance", "social"]:
        raw = await r.get(f"{WORKER_HEARTBEAT_PREFIX}{worker}")
        if not raw:
            out[worker] = {
                "worker": worker,
                "status": "offline",
                "last_poll": None,
                "last_signal_count": 0,
                "last_error": "no_heartbeat",
                "meta": {},
            }
            continue
        try:
            out[worker] = json.loads(raw)
        except Exception:
            out[worker] = {
                "worker": worker,
                "status": "offline",
                "last_poll": None,
                "last_signal_count": 0,
                "last_error": "invalid_heartbeat_json",
                "meta": {},
            }
    return out
