"""Shared anomaly scoring logic used by all ingestion workers."""

import json
import math
from datetime import datetime, timezone
from app.core.redis_client import get_redis, BASELINE_KEY


def grid_cell_key(lat: float, lon: float) -> str:
    """Compute geographic grid cell key from lat/lon."""
    return f"{int(lat):+04d}_{int(lon):+04d}"


async def compute_anomaly_severity(lat: float, lon: float, event_weight: float = 1.0) -> float:
    """
    Compute anomaly severity using rolling baseline z-score.
    Returns severity in [0.0, 1.0]. Returns 0.0 if below threshold.
    """
    redis = await get_redis()
    cell = grid_cell_key(lat, lon)
    key = BASELINE_KEY.format(grid_cell=cell)

    raw = await redis.get(key)
    if raw:
        baseline = json.loads(raw)
    else:
        baseline = {
            "event_count_7d": 0,
            "sum_x": 3.0,
            "sum_x2": 12.0,
            "n_hours": 2,
            "last_updated": datetime.now(timezone.utc).isoformat(),
        }

    baseline["event_count_7d"] = baseline.get("event_count_7d", 0) + 1
    baseline["sum_x"] = baseline.get("sum_x", 0.0) + event_weight
    baseline["sum_x2"] = baseline.get("sum_x2", 0.0) + event_weight ** 2
    n = baseline.get("n_hours", 1)

    mean = baseline["sum_x"] / max(n, 1)
    variance = (baseline["sum_x2"] / max(n, 1)) - mean ** 2
    std = math.sqrt(max(variance, 0))

    current_rate = event_weight
    z = (current_rate - mean) / (std + 0.001)

    # Cold start: if fewer than 3 data points, use event_weight directly
    # to avoid the z-score being ~0 when there's no baseline history
    if n < 10:
        severity = min(1.0, max(0.0, event_weight / 3.0))
    else:
        severity = min(1.0, max(0.0, (z - 1.5) / 3.5))

    baseline["n_hours"] = n + 1
    baseline["last_updated"] = datetime.now(timezone.utc).isoformat()
    await redis.setex(key, 7 * 86400, json.dumps(baseline))  # 7-day TTL

    return severity
