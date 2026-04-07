"""
Convergence Engine: detects when >=3 independent agents have all flagged
anomalies within 500km of each other within a 6-hour sliding window.
"""

import asyncio
import uuid
import json
import logging
from datetime import datetime, timedelta, timezone
from haversine import haversine
from sqlalchemy import select
from app.core.database import AsyncSessionLocal
from app.core.models import AgentRun, ConvergenceEvent, AgentCredibility
from app.core.redis_client import get_redis, CHANNEL_AGENTS, CHANNEL_CONVERGENCE
from app.core.redis_client import publish_system_log
from app.intelligence.briefing import generate_briefing

logger = logging.getLogger(__name__)

CONVERGENCE_RADIUS_KM = 500.0
CONVERGENCE_WINDOW_HOURS = 6
MIN_AGENTS_FOR_CONVERGENCE = 3


async def run_convergence_loop():
    """Subscribe to CHANNEL_AGENTS and check for convergence on each new agent run."""
    logger.info("Convergence engine starting")
    redis = await get_redis()
    pubsub = redis.pubsub()
    await pubsub.subscribe(CHANNEL_AGENTS)

    async for message in pubsub.listen():
        if message["type"] != "message":
            continue
        try:
            agent_run = json.loads(message["data"])
            asyncio.create_task(check_convergence(agent_run))
        except Exception as e:
            logger.error(f"Convergence check error: {e}")


async def check_convergence(new_run: dict):
    """
    Given a new agent run, check if it forms a convergence cluster with existing
    recent runs from different agents.
    """
    cutoff = datetime.utcnow() - timedelta(hours=CONVERGENCE_WINDOW_HOURS)

    async with AsyncSessionLocal() as session:
        result = await session.execute(
            select(AgentRun).where(AgentRun.created_at >= cutoff)
        )
        recent_runs = result.scalars().all()

    new_point = (new_run["lat"], new_run["lon"])
    cluster = []

    for run in recent_runs:
        try:
            dist = haversine(new_point, (run.lat, run.lon))
            if dist <= CONVERGENCE_RADIUS_KM:
                cluster.append(run)
        except Exception:
            continue

    # Ensure cluster has >= MIN_AGENTS distinct agents
    agents_in_cluster = {r.agent_name for r in cluster}
    if len(agents_in_cluster) < MIN_AGENTS_FOR_CONVERGENCE:
        return

    # Avoid duplicate convergence events
    redis = await get_redis()
    cluster_key = f"vigil:convergence_lock:{int(new_point[0])}_{int(new_point[1])}"
    if await redis.get(cluster_key):
        return
    await redis.setex(cluster_key, 3600, "locked")

    # Load credibility weights
    async with AsyncSessionLocal() as session:
        creds_result = await session.execute(select(AgentCredibility))
        creds = {
            c.agent_name: c.credibility_weight for c in creds_result.scalars().all()
        }

    # Compute consensus score: weighted average of severity scores
    total_weight = sum(creds.get(r.agent_name, 1.0) for r in cluster)
    weighted_sum = sum(
        r.severity_score * creds.get(r.agent_name, 1.0) for r in cluster
    )
    consensus_score = weighted_sum / total_weight if total_weight > 0 else 0.0

    # Determine severity label
    if consensus_score >= 7.5:
        severity = "CRITICAL"
    elif consensus_score >= 5.5:
        severity = "HIGH"
    elif consensus_score >= 3.5:
        severity = "MEDIUM"
    else:
        severity = "LOW"

    # Compute centroid of cluster
    centroid_lat = sum(r.lat for r in cluster) / len(cluster)
    centroid_lon = sum(r.lon for r in cluster) / len(cluster)

    # Generate LLM briefing
    briefing_text = await generate_briefing(cluster, consensus_score, severity)

    # Save to database
    event_id = str(uuid.uuid4())
    conv_event = ConvergenceEvent(
        id=event_id,
        lat=centroid_lat,
        lon=centroid_lon,
        radius_km=CONVERGENCE_RADIUS_KM,
        consensus_score=round(consensus_score, 2),
        severity=severity,
        contributing_agent_runs=[r.id for r in cluster],
        contributing_domains=list(agents_in_cluster),
        briefing=briefing_text,
    )
    async with AsyncSessionLocal() as session:
        session.add(conv_event)
        await session.commit()

    # Publish to WebSocket clients
    event_payload = {
        "type": "convergence",
        "id": event_id,
        "lat": centroid_lat,
        "lon": centroid_lon,
        "consensus_score": round(consensus_score, 2),
        "severity": severity,
        "contributing_domains": list(agents_in_cluster),
        "contributing_signals": [
            {
                "agent": r.agent_name,
                "lat": r.lat,
                "lon": r.lon,
                "reasoning": r.reasoning,
            }
            for r in cluster
        ],
        "briefing": briefing_text,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await redis.publish(CHANNEL_CONVERGENCE, json.dumps(event_payload))
    await publish_system_log("Convergence", "alert", f"CONVERGENCE FIRED :: {len(agents_in_cluster)} agents correlated at {centroid_lat:.1f}°N, {centroid_lon:.1f}°E — SEVERITY: {severity}")
    logger.info(
        f"CONVERGENCE EVENT: {severity} at ({centroid_lat:.2f}, {centroid_lon:.2f}) "
        f"with {len(agents_in_cluster)} agents, score={consensus_score:.2f}"
    )
