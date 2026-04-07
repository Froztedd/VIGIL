"""Advanced API endpoints for VIGIL frontend views."""

import json
import re
import uuid
import logging
from datetime import datetime, timedelta, timezone
from math import radians, sin, cos, sqrt, atan2

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select, func, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db, AsyncSessionLocal
from app.core.models import AgentRun, ConvergenceEvent, Signal, AgentCredibility
from app.core.redis_client import get_redis, CHANNEL_AGENTS, publish_system_log
from app.intelligence.rag import retrieve_historical_analogues
from app.intelligence.insights import build_actionable_insights

logger = logging.getLogger(__name__)

router = APIRouter()


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Return distance in km between two lat/lon points."""
    R = 6371.0
    la1, lo1, la2, lo2 = map(radians, [lat1, lon1, lat2, lon2])
    dlat = la2 - la1
    dlon = lo2 - lo1
    a = sin(dlat / 2) ** 2 + cos(la1) * cos(la2) * sin(dlon / 2) ** 2
    return R * 2 * atan2(sqrt(a), sqrt(1 - a))


def serialize_agent_run(r: AgentRun) -> dict:
    return {
        "type": "agent_run",
        "id": r.id,
        "signal_id": r.signal_id,
        "agent_name": r.agent_name,
        "lat": r.lat,
        "lon": r.lon,
        "severity_score": r.severity_score,
        "confidence": r.confidence,
        "reasoning": r.reasoning,
        "llm_enriched": bool(r.llm_enriched),
        "top_analogues": r.top_analogues or [],
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }


def serialize_convergence(e: ConvergenceEvent) -> dict:
    return {
        "type": "convergence",
        "id": e.id,
        "lat": e.lat,
        "lon": e.lon,
        "consensus_score": e.consensus_score,
        "severity": e.severity,
        "contributing_domains": e.contributing_domains or [],
        "contributing_agent_runs": e.contributing_agent_runs or [],
        "briefing": e.briefing,
        "resolved": e.resolved,
        "created_at": e.created_at.isoformat() if e.created_at else None,
    }


# ---------------------------------------------------------------------------
# Endpoint 1: GET /signals/nearby
# ---------------------------------------------------------------------------

@router.get("/signals/nearby")
async def get_nearby_signals(
    lat: float = Query(...),
    lon: float = Query(...),
    radius_km: float = Query(500.0),
    limit: int = Query(5),
    db: AsyncSession = Depends(get_db),
):
    """Return agent runs within radius_km of a point, sorted by distance."""
    cutoff = datetime.utcnow() - timedelta(hours=24)
    result = await db.execute(
        select(AgentRun).where(AgentRun.created_at >= cutoff)
    )
    runs = result.scalars().all()

    nearby = []
    for r in runs:
        dist = haversine_km(lat, lon, r.lat, r.lon)
        if dist <= radius_km:
            data = serialize_agent_run(r)
            data["distance_km"] = round(dist, 1)
            nearby.append(data)

    nearby.sort(key=lambda x: x["distance_km"])
    return nearby[:limit]


# ---------------------------------------------------------------------------
# Endpoint 2: GET /signals/region
# ---------------------------------------------------------------------------

@router.get("/signals/region")
async def get_region_signals(
    lat: float = Query(...),
    lon: float = Query(...),
    radius_km: float = Query(500.0),
    hours: int = Query(6),
    db: AsyncSession = Depends(get_db),
):
    """Return signals in a region + 15-minute time buckets for velocity chart."""
    cutoff = datetime.utcnow() - timedelta(hours=hours)
    result = await db.execute(
        select(AgentRun).where(AgentRun.created_at >= cutoff)
    )
    runs = result.scalars().all()

    nearby = []
    for r in runs:
        dist = haversine_km(lat, lon, r.lat, r.lon)
        if dist <= radius_km:
            nearby.append(r)

    # Build 15-min buckets
    bucket_size = timedelta(minutes=15)
    buckets: dict[str, int] = {}
    for r in nearby:
        if r.created_at:
            # Round down to 15-min bucket
            ts = r.created_at
            bucket_start = ts.replace(
                minute=(ts.minute // 15) * 15, second=0, microsecond=0
            )
            key = bucket_start.strftime("%H:%M")
            buckets[key] = buckets.get(key, 0) + 1

    # Sort buckets chronologically
    sorted_buckets = [
        {"time": k, "count": v}
        for k, v in sorted(buckets.items())
    ]

    return {
        "signals": [serialize_agent_run(r) for r in nearby],
        "buckets": sorted_buckets,
        "total": len(nearby),
    }


# ---------------------------------------------------------------------------
# Endpoint 3: GET /metrics
# ---------------------------------------------------------------------------

@router.get("/metrics")
async def get_metrics(db: AsyncSession = Depends(get_db)):
    """Live metrics for the MetricsRow component."""
    now = datetime.utcnow()
    hour_ago = now - timedelta(hours=1)
    day_ago = now - timedelta(hours=24)

    # Agents online: distinct agent names with runs in last hour
    agents_result = await db.execute(
        select(func.count(func.distinct(AgentRun.agent_name)))
        .where(AgentRun.created_at >= hour_ago)
    )
    agents_online = agents_result.scalar() or 0

    # Signals in last 24h
    signals_result = await db.execute(
        select(func.count(AgentRun.id)).where(AgentRun.created_at >= day_ago)
    )
    signals_24h = signals_result.scalar() or 0

    # Active convergence events (unresolved)
    conv_result = await db.execute(
        select(func.count(ConvergenceEvent.id))
        .where(ConvergenceEvent.resolved == False)
    )
    convergences = conv_result.scalar() or 0

    return {
        "agents_online": agents_online,
        "signals_24h": signals_24h,
        "convergences": convergences,
        "latency_ms": 42,
    }


# ---------------------------------------------------------------------------
# Endpoint 4: GET /intelligence/report
# ---------------------------------------------------------------------------

@router.get("/intelligence/report")
async def get_intelligence_report(
    lat: float = Query(...),
    lon: float = Query(...),
    db: AsyncSession = Depends(get_db),
):
    """LLM-generated regional intelligence report."""
    cutoff = datetime.utcnow() - timedelta(hours=12)
    result = await db.execute(
        select(AgentRun).where(AgentRun.created_at >= cutoff)
    )
    runs = result.scalars().all()

    nearby = []
    for r in runs:
        dist = haversine_km(lat, lon, r.lat, r.lon)
        if dist <= 500:
            nearby.append(r)

    # Get historical analogues via RAG
    analogues = await retrieve_historical_analogues(
        lat=lat, lon=lon, domain="multi", severity=0.5, top_k=5
    )

    # Build context for LLM
    signal_summary = "\n".join(
        f"- {r.agent_name} (severity {r.severity_score:.1f}): {r.reasoning}"
        for r in nearby[:15]
    )
    analogue_summary = "\n".join(
        f"- {a['title']} ({a.get('date', 'unknown')}): {a['description'][:150]}"
        for a in analogues
    )

    # If no signals nearby, return empty report
    if not nearby:
        return {
            "summary": f"No significant intelligence signals detected within 500km of ({lat:.2f}, {lon:.2f}) in the last 12 hours.",
            "historical_analogues": [
                {
                    "title": a.get("title", ""),
                    "match_pct": round(a.get("similarity", 0) * 100),
                    "date": a.get("date", ""),
                }
                for a in analogues
            ],
            "conflict_probability": 0.0,
            "signal_count": 0,
        }

    # Generate LLM report
    try:
        from app.agents.base_agent import llm

        prompt = f"""You are VIGIL's regional intelligence analysis system. Generate a concise 3-4 sentence
executive summary of the current situation near coordinates ({lat:.2f}, {lon:.2f}).

Recent agent findings in this region:
{signal_summary if signal_summary else "No recent findings."}

Historical analogues from this region:
{analogue_summary if analogue_summary else "No close historical analogues found."}

Provide:
1. A 3-4 sentence executive summary (factual, no speculation)
2. A conflict probability estimate from 0.0 to 1.0

Respond in this exact JSON format:
{{"summary": "...", "conflict_probability": 0.35}}"""

        response = await llm.ainvoke([{"role": "user", "content": prompt}])
        match = re.search(r"\{.*\}", response.content, re.DOTALL)
        if match:
            parsed = json.loads(match.group())
            summary = parsed.get("summary", "Analysis complete.")
            conflict_prob = float(parsed.get("conflict_probability", 0.0))
        else:
            summary = response.content.strip()
            conflict_prob = 0.3
    except Exception as e:
        logger.error(f"Intelligence report LLM error: {e}")
        avg_sev = sum(r.severity_score for r in nearby) / len(nearby)
        summary = (
            f"VIGIL has detected {len(nearby)} signals within 500km of this region "
            f"in the last 12 hours with an average severity of {avg_sev:.1f}. "
            f"Multiple agent domains are reporting activity. Manual analysis recommended."
        )
        conflict_prob = min(1.0, avg_sev / 10.0)

    return {
        "summary": summary,
        "historical_analogues": [
            {
                "title": a.get("title", ""),
                "match_pct": round(a.get("similarity", 0) * 100),
                "date": a.get("date", ""),
            }
            for a in analogues
        ],
        "conflict_probability": round(conflict_prob, 2),
        "signal_count": len(nearby),
    }


# ---------------------------------------------------------------------------
# Endpoint 5: GET /convergence/search
# ---------------------------------------------------------------------------

@router.get("/convergence/search")
async def search_convergence(
    domains: str = Query(None, description="Comma-separated domain list"),
    min_severity: float = Query(None),
    start: str = Query(None, description="ISO datetime"),
    end: str = Query(None, description="ISO datetime"),
    limit: int = Query(50),
    db: AsyncSession = Depends(get_db),
):
    """Search convergence events with filters."""
    query = select(ConvergenceEvent).order_by(ConvergenceEvent.created_at.desc())

    filters = []
    if start:
        try:
            start_dt = datetime.fromisoformat(start.replace("Z", "+00:00"))
            filters.append(ConvergenceEvent.created_at >= start_dt)
        except ValueError:
            pass
    if end:
        try:
            end_dt = datetime.fromisoformat(end.replace("Z", "+00:00"))
            filters.append(ConvergenceEvent.created_at <= end_dt)
        except ValueError:
            pass

    if filters:
        query = query.where(and_(*filters))

    query = query.limit(limit)
    result = await db.execute(query)
    events = result.scalars().all()

    # Post-filter by domains and severity (JSON column filtering)
    filtered = []
    domain_set = set(d.strip() for d in domains.split(",")) if domains else None
    for e in events:
        if min_severity is not None and e.consensus_score < min_severity:
            continue
        if domain_set:
            event_domains = set(e.contributing_domains or [])
            if not event_domains.intersection(domain_set):
                continue
        filtered.append(serialize_convergence(e))

    return filtered


# ---------------------------------------------------------------------------
# Endpoint 6: GET /convergence/{event_id}/timeline
# ---------------------------------------------------------------------------

@router.get("/convergence/{event_id}/timeline")
async def get_convergence_timeline(
    event_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Return contributing signals in chronological order for timeline replay."""
    result = await db.execute(
        select(ConvergenceEvent).where(ConvergenceEvent.id == event_id)
    )
    event = result.scalar_one_or_none()
    if not event:
        return {"error": "Not found", "signals": []}

    signals = []
    if event.contributing_agent_runs:
        for run_id in event.contributing_agent_runs:
            run_result = await db.execute(
                select(AgentRun).where(AgentRun.id == run_id)
            )
            run = run_result.scalar_one_or_none()
            if run:
                signals.append(serialize_agent_run(run))

    # Sort chronologically
    signals.sort(key=lambda x: x.get("created_at") or "")

    return {
        "event": serialize_convergence(event),
        "signals": signals,
    }


# ---------------------------------------------------------------------------
# Endpoint 7: POST /query
# ---------------------------------------------------------------------------

class QueryRequest(BaseModel):
    question: str


@router.post("/query")
async def ai_query(body: QueryRequest, db: AsyncSession = Depends(get_db)):
    """AI query endpoint — answers questions using recent intelligence data as context."""
    question = body.question

    # Build context from recent data
    recent_runs_result = await db.execute(
        select(AgentRun).order_by(AgentRun.created_at.desc()).limit(20)
    )
    recent_runs = recent_runs_result.scalars().all()

    recent_conv_result = await db.execute(
        select(ConvergenceEvent).order_by(ConvergenceEvent.created_at.desc()).limit(5)
    )
    recent_conv = recent_conv_result.scalars().all()

    runs_context = "\n".join(
        f"- [{r.agent_name}] at ({r.lat:.2f}, {r.lon:.2f}), severity={r.severity_score:.1f}: {r.reasoning}"
        for r in recent_runs
    )
    conv_context = "\n".join(
        f"- Convergence at ({e.lat:.2f}, {e.lon:.2f}), severity={e.severity}, "
        f"score={e.consensus_score:.1f}, domains={e.contributing_domains}: {e.briefing or 'No briefing'}"
        for e in recent_conv
    )

    system_prompt = """You are VIGIL, an AI-powered global intelligence analysis system. You have access to
real-time data from 5 specialized agents: FlightAgent (aviation), NewsAgent (GDELT news),
MaritimeAgent (AIS shipping), FinanceAgent (market anomalies), and SocialAgent (social media).

You detect convergence events when >= 3 agents report correlated anomalies within 500km and 6 hours.

Answer questions factually based on the provided context. If asked about a specific region,
you may suggest a fly_to action. If a convergence event is relevant, suggest show_convergence.

After your text response, optionally include a JSON actions block on a new line:
ACTIONS: [{"action": "fly_to", "lat": 26.5, "lon": 56.3}]
or
ACTIONS: [{"action": "show_convergence", "id": "event-uuid-here"}]

Only include actions when directly relevant to the query."""

    user_msg = f"""Recent agent outputs (last 20):
{runs_context if runs_context else "No recent agent runs."}

Recent convergence events (last 5):
{conv_context if conv_context else "No recent convergence events."}

User question: {question}"""

    try:
        from app.agents.base_agent import llm
        response = await llm.ainvoke([
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_msg},
        ])
        text = response.content.strip()

        # Parse optional actions block
        actions = []
        actions_match = re.search(r"ACTIONS:\s*(\[.*\])", text, re.DOTALL)
        if actions_match:
            try:
                actions = json.loads(actions_match.group(1))
                text = text[:actions_match.start()].strip()
            except json.JSONDecodeError:
                pass

        return {"response": text, "actions": actions}
    except Exception as e:
        logger.error(f"AI query error: {e}")
        # Deterministic fallback: search signals by keyword and summarize
        return _build_deterministic_query_response(question, recent_runs, recent_conv)


# ---------------------------------------------------------------------------
# Endpoint 8: POST /terminal/command
# ---------------------------------------------------------------------------

class TerminalCommandRequest(BaseModel):
    command: str


@router.post("/terminal/command")
async def terminal_command(body: TerminalCommandRequest, db: AsyncSession = Depends(get_db)):
    """Execute terminal commands: status, inject, query."""
    parts = body.command.strip().split()
    if not parts:
        return {"output": "ERROR: Empty command", "signals": []}

    cmd = parts[0].lower()

    if cmd == "status":
        # Return agent statuses
        agent_names = ["FlightAgent", "NewsAgent", "MaritimeAgent", "FinanceAgent", "SocialAgent"]
        output_lines = ["VIGIL AGENT STATUS REPORT", "=" * 40]

        for name in agent_names:
            last_run_result = await db.execute(
                select(AgentRun.created_at)
                .where(AgentRun.agent_name == name)
                .order_by(AgentRun.created_at.desc())
                .limit(1)
            )
            last_run = last_run_result.scalar_one_or_none()

            count_result = await db.execute(
                select(func.count(AgentRun.id))
                .where(AgentRun.agent_name == name)
                .where(AgentRun.created_at >= datetime.utcnow() - timedelta(hours=24))
            )
            count_24h = count_result.scalar() or 0

            status = "ONLINE" if last_run and (datetime.utcnow() - last_run).total_seconds() < 7200 else "IDLE"
            last_str = last_run.strftime("%H:%M:%S UTC") if last_run else "never"
            output_lines.append(f"  {name:<16} [{status}]  signals_24h={count_24h}  last={last_str}")

        return {"output": "\n".join(output_lines), "signals": []}

    elif cmd == "inject" and len(parts) >= 5:
        # inject <domain> <lat> <lon> <severity>
        try:
            domain = parts[1]
            lat = float(parts[2])
            lon = float(parts[3])
            severity = float(parts[4])

            signal = {
                "id": str(uuid.uuid4()),
                "domain": domain,
                "lat": lat,
                "lon": lon,
                "severity": round(severity, 3),
                "confidence": 0.8,
                "raw_data": {"anomaly_type": "manual_inject", "source": "terminal"},
                "created_at": datetime.now(timezone.utc).isoformat(),
            }

            # Publish to the domain's channel
            from app.core.redis_client import (
                CHANNEL_FLIGHTS, CHANNEL_NEWS, CHANNEL_MARITIME,
                CHANNEL_FINANCE, CHANNEL_SOCIAL,
            )
            channel_map = {
                "flight": CHANNEL_FLIGHTS,
                "news": CHANNEL_NEWS,
                "maritime": CHANNEL_MARITIME,
                "finance": CHANNEL_FINANCE,
                "social": CHANNEL_SOCIAL,
            }
            channel = channel_map.get(domain, CHANNEL_FLIGHTS)
            redis = await get_redis()
            await redis.publish(channel, json.dumps(signal))

            return {
                "output": f"INJECTED: {domain} signal at ({lat}, {lon}) severity={severity}\n"
                          f"Signal ID: {signal['id']}\nPublished to {channel}",
                "signals": [signal],
            }
        except (ValueError, IndexError) as e:
            return {"output": f"ERROR: inject <domain> <lat> <lon> <severity>\n{e}", "signals": []}

    elif cmd == "query" and len(parts) >= 3:
        # query <lat> <lon>
        try:
            lat = float(parts[1])
            lon = float(parts[2])
            radius = float(parts[3]) if len(parts) > 3 else 500.0

            cutoff = datetime.utcnow() - timedelta(hours=24)
            result = await db.execute(
                select(AgentRun).where(AgentRun.created_at >= cutoff)
            )
            runs = result.scalars().all()

            nearby = []
            for r in runs:
                dist = haversine_km(lat, lon, r.lat, r.lon)
                if dist <= radius:
                    nearby.append((dist, r))
            nearby.sort(key=lambda x: x[0])

            output_lines = [f"QUERY: Signals within {radius}km of ({lat}, {lon})", f"Found: {len(nearby)} signals", ""]
            for dist, r in nearby[:10]:
                output_lines.append(
                    f"  [{r.agent_name}] {dist:.0f}km — severity={r.severity_score:.1f} — {r.reasoning[:80]}"
                )

            return {
                "output": "\n".join(output_lines),
                "signals": [serialize_agent_run(r) for _, r in nearby[:10]],
            }
        except (ValueError, IndexError) as e:
            return {"output": f"ERROR: query <lat> <lon> [radius_km]\n{e}", "signals": []}

    elif cmd == "help":
        return {
            "output": "VIGIL Terminal Commands:\n"
                      "  status                          — Show agent status report\n"
                      "  inject <domain> <lat> <lon> <severity> — Inject test signal\n"
                      "  query <lat> <lon> [radius_km]   — Query signals near a point\n"
                      "  help                            — Show this message",
            "signals": [],
        }

    else:
        return {
            "output": f"UNKNOWN COMMAND: {body.command}\nType 'help' for available commands.",
            "signals": [],
        }


# ---------------------------------------------------------------------------
# Endpoint 9: GET /agents/credibility
# ---------------------------------------------------------------------------

@router.get("/agents/credibility")
async def get_agents_credibility(db: AsyncSession = Depends(get_db)):
    """Return credibility weights for all agents."""
    result = await db.execute(select(AgentCredibility))
    creds = result.scalars().all()

    agents = {}
    for c in creds:
        agents[c.agent_name] = {
            "agent_name": c.agent_name,
            "credibility_weight": c.credibility_weight,
            "total_signals": c.total_signals,
            "confirmed_events": c.confirmed_events,
            "updated_at": c.updated_at.isoformat() if c.updated_at else None,
        }

    # Fill defaults for missing agents
    for name in ["FlightAgent", "NewsAgent", "MaritimeAgent", "FinanceAgent", "SocialAgent"]:
        if name not in agents:
            agents[name] = {
                "agent_name": name,
                "credibility_weight": 1.0,
                "total_signals": 0,
                "confirmed_events": 0,
                "updated_at": None,
            }

    return agents


# ---------------------------------------------------------------------------
# Endpoint 10: PUT /agents/credibility/{agent_name}
# ---------------------------------------------------------------------------

class CredibilityUpdateRequest(BaseModel):
    credibility_weight: float


@router.put("/agents/credibility/{agent_name}")
async def update_agent_credibility(
    agent_name: str,
    body: CredibilityUpdateRequest,
    db: AsyncSession = Depends(get_db),
):
    """Update credibility weight for a specific agent."""
    result = await db.execute(
        select(AgentCredibility).where(AgentCredibility.agent_name == agent_name)
    )
    cred = result.scalar_one_or_none()
    if not cred:
        cred = AgentCredibility(agent_name=agent_name, credibility_weight=body.credibility_weight)
        db.add(cred)
    else:
        cred.credibility_weight = body.credibility_weight
        cred.updated_at = datetime.utcnow()
    await db.commit()
    await publish_system_log("SYSTEM", "info", f"Credibility weight updated: {agent_name} → {body.credibility_weight:.2f}")
    return {"status": "ok", "agent_name": agent_name, "credibility_weight": body.credibility_weight}


# ---------------------------------------------------------------------------
# Endpoint 11: POST /system/cache-flush
# ---------------------------------------------------------------------------

@router.post("/system/cache-flush")
async def flush_cache():
    """Purge Redis baseline keys to reset anomaly scoring."""
    redis = await get_redis()
    deleted = 0

    for pattern in ["vigil:baseline:*", "vigil:social_stats:*"]:
        cursor = 0
        while True:
            cursor, keys = await redis.scan(cursor, match=pattern, count=100)
            if keys:
                await redis.delete(*keys)
                deleted += len(keys)
            if cursor == 0:
                break

    await publish_system_log("SYSTEM", "warning", f"Cache purged: {deleted} baseline keys deleted")
    return {"status": "ok", "keys_deleted": deleted}


# ---------------------------------------------------------------------------
# Endpoint 12: POST /system/simulation
# ---------------------------------------------------------------------------

@router.post("/system/simulation")
async def launch_simulation():
    """Inject 5 test signals across all domains for full recon simulation."""
    from app.core.redis_client import (
        CHANNEL_FLIGHTS, CHANNEL_NEWS, CHANNEL_MARITIME,
        CHANNEL_FINANCE, CHANNEL_SOCIAL,
    )
    redis = await get_redis()

    test_signals = [
        {"domain": "flight", "channel": CHANNEL_FLIGHTS, "lat": 33.94, "lon": -118.41},
        {"domain": "news", "channel": CHANNEL_NEWS, "lat": 50.45, "lon": 30.52},
        {"domain": "maritime", "channel": CHANNEL_MARITIME, "lat": 1.29, "lon": 103.85},
        {"domain": "finance", "channel": CHANNEL_FINANCE, "lat": 40.71, "lon": -74.01},
        {"domain": "social", "channel": CHANNEL_SOCIAL, "lat": 35.68, "lon": 51.39},
    ]

    injected = []
    for sig_def in test_signals:
        signal = {
            "id": str(uuid.uuid4()),
            "domain": sig_def["domain"],
            "lat": sig_def["lat"],
            "lon": sig_def["lon"],
            "severity": 0.7,
            "confidence": 0.75,
            "raw_data": {"anomaly_type": "simulation", "source": "recon_simulation"},
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await redis.publish(sig_def["channel"], json.dumps(signal))
        injected.append(signal)

    await publish_system_log("SYSTEM", "alert", "FULL RECON SIMULATION LAUNCHED — 5 test signals injected across all domains")
    return {"status": "ok", "signals_injected": len(injected), "signals": injected}


# ---------------------------------------------------------------------------
# Endpoint 13: GET /insights/active
# ---------------------------------------------------------------------------

@router.get("/insights/active")
async def get_active_insights(
    hours: int = Query(6, ge=1, le=48),
    db: AsyncSession = Depends(get_db),
):
    """Return ranked actionable insights built from recent multi-agent runs."""
    cutoff = datetime.utcnow() - timedelta(hours=hours)
    result = await db.execute(
        select(AgentRun).where(AgentRun.created_at >= cutoff)
    )
    runs = result.scalars().all()
    insights = build_actionable_insights(runs)
    return {
        "count": len(insights),
        "window_hours": hours,
        "insights": insights,
    }


# ---------------------------------------------------------------------------
# Endpoint 14: GET /insights/region
# ---------------------------------------------------------------------------

@router.get("/insights/region")
async def get_region_insights(
    lat: float = Query(...),
    lon: float = Query(...),
    radius_km: float = Query(800.0, ge=50.0, le=2500.0),
    hours: int = Query(12, ge=1, le=72),
    db: AsyncSession = Depends(get_db),
):
    """Return actionable insights scoped to a region."""
    cutoff = datetime.utcnow() - timedelta(hours=hours)
    result = await db.execute(
        select(AgentRun).where(AgentRun.created_at >= cutoff)
    )
    runs = result.scalars().all()
    nearby = [r for r in runs if haversine_km(lat, lon, r.lat, r.lon) <= radius_km]
    insights = build_actionable_insights(nearby)
    return {
        "count": len(insights),
        "window_hours": hours,
        "radius_km": radius_km,
        "insights": insights,
    }


# ---------------------------------------------------------------------------
# Endpoint 15: GET /intelligence/region  — On-demand region intelligence
# ---------------------------------------------------------------------------

REGION_INTEL_PROMPT = """You are VIGIL's intelligence analyst. You have data from multiple
independent monitoring systems for a specific geographic region. Produce a brief, clear
intelligence report in exactly this structure:

SITUATION: One paragraph. What is happening in this region right now, stated as facts.
Reference specific data points (flight heading changes, vessel movements, news clusters,
market movements, social media bursts) as evidence.

CONTEXT: One paragraph. How does this compare to historical patterns? Reference the
historical analogues provided. State the similarity clearly. Mention what happened after
those historical events.

OUTLOOK: 2-3 sentences. Based on the current pattern and historical precedent, what
should an observer watch for in the next 6-24 hours? Be specific — name the indicators
that would confirm or disconfirm the pattern.

Rules:
- Use plain language. No jargon. No military terminology.
- State facts, not speculation.
- If data is limited (fewer than 3 domains reporting), say so explicitly.
- Never claim certainty. Use "suggests", "indicates", "consistent with", not "confirms" or "proves".
- Keep each section to 3-4 sentences maximum.
"""


def _get_sector_name(lat: float, lon: float) -> str:
    """Map lat/lon to a human-readable sector name."""
    sectors = [
        (26.2, 56.3, "Strait of Hormuz"),
        (1.3, 103.8, "Singapore Strait"),
        (25.0, 120.0, "Taiwan Strait"),
        (12.5, 43.2, "Bab el-Mandeb"),
        (35.9, -5.4, "Strait of Gibraltar"),
        (31.0, 32.4, "Suez Corridor"),
        (50.4, 30.5, "Ukraine / Black Sea"),
        (33.5, 36.3, "Eastern Mediterranean"),
        (39.9, 116.4, "East Asia"),
        (38.9, -77.0, "North America"),
        (-15.8, -47.9, "South America"),
        (35.7, 139.7, "Japan / Pacific"),
    ]
    for rlat, rlon, name in sectors:
        if haversine_km(lat, lon, rlat, rlon) <= 500:
            return name
    ns = "N" if lat >= 0 else "S"
    ew = "E" if lon >= 0 else "W"
    return f"Sector {abs(lat):.1f}°{ns} / {abs(lon):.1f}°{ew}"


@router.get("/intelligence/region")
async def get_region_intelligence(
    lat: float = Query(...),
    lon: float = Query(...),
    radius_km: float = Query(500.0, ge=50.0, le=2500.0),
    db: AsyncSession = Depends(get_db),
):
    """On-demand region intelligence: deterministic data + optional LLM synthesis."""
    import asyncio as _asyncio

    # Step 1: Deterministic data (always available, fast)
    cutoff_24h = datetime.utcnow() - timedelta(hours=24)
    result = await db.execute(
        select(AgentRun).where(AgentRun.created_at >= cutoff_24h)
    )
    all_runs = result.scalars().all()

    # Filter by radius
    nearby_runs = [
        r for r in all_runs
        if haversine_km(lat, lon, r.lat, r.lon) <= radius_km
    ]

    # Group by domain
    by_domain: dict[str, list] = {}
    for run in nearby_runs:
        domain = run.agent_name.replace("Agent", "").lower()
        if domain not in by_domain:
            by_domain[domain] = []
        by_domain[domain].append({
            "id": run.id,
            "severity_score": run.severity_score,
            "reasoning": run.reasoning,
            "created_at": run.created_at.isoformat() if run.created_at else None,
            "raw_data": run.top_analogues,
            "llm_enriched": bool(getattr(run, "llm_enriched", True)),
        })

    # Summary stats
    active_domains = list(by_domain.keys())
    total_signals = len(nearby_runs)
    avg_severity = (
        sum(r.severity_score for r in nearby_runs) / len(nearby_runs)
        if nearby_runs else 0
    )

    # Historical analogues from pgvector
    analogues = await retrieve_historical_analogues(lat, lon, "multi", avg_severity / 10)

    # Confidence assessment
    confidence = "HIGH" if len(active_domains) >= 4 else \
                 "MODERATE" if len(active_domains) >= 2 else \
                 "LOW"
    confidence_note = None
    if len(active_domains) < 3:
        missing = [d for d in ["flight", "news", "maritime", "finance", "social"] if d not in active_domains]
        confidence_note = f"Limited data: {', '.join(missing)} streams not reporting for this region."

    deterministic = {
        "region": {
            "lat": lat,
            "lon": lon,
            "radius_km": radius_km,
            "sector_name": _get_sector_name(lat, lon),
        },
        "summary": {
            "active_domains": active_domains,
            "total_signals_24h": total_signals,
            "average_severity": round(avg_severity, 1),
            "confidence": confidence,
            "confidence_note": confidence_note,
        },
        "signals_by_domain": by_domain,
        "historical_analogues": analogues,
    }

    # Step 2: LLM synthesis (optional, may fail)
    llm_report = None
    try:
        llm_report = await _asyncio.wait_for(
            _generate_region_report(deterministic),
            timeout=20.0,
        )
    except Exception as e:
        logger.warning(f"LLM region report failed: {e}")

    return {
        **deterministic,
        "intelligence_report": llm_report,
        "llm_available": llm_report is not None,
    }


async def _generate_region_report(data: dict) -> dict:
    """Ask LLM to synthesize the deterministic data into a structured report."""
    from app.agents.base_agent import llm as region_llm

    # Build context from the data
    context_parts = []
    for domain, signals in data["signals_by_domain"].items():
        context_parts.append(f"\n{domain.upper()} ({len(signals)} signals):")
        for s in signals[:5]:
            context_parts.append(f"  - Severity {s['severity_score']:.1f}: {s['reasoning']}")

    analogues_text = ""
    if data["historical_analogues"]:
        analogues_text = "\nHistorical analogues:\n" + "\n".join([
            f"  - {a['title']} ({a['date']}): {a.get('description', '')[:100]} "
            f"(similarity: {a.get('similarity', 0):.0%})"
            for a in data["historical_analogues"]
        ])

    prompt = REGION_INTEL_PROMPT + f"""

Region: {data['region']['sector_name']} ({data['region']['lat']:.2f}°N, {data['region']['lon']:.2f}°E)
Active domains: {', '.join(data['summary']['active_domains'])}
Confidence: {data['summary']['confidence']}
{data['summary'].get('confidence_note') or ''}

Signal data:
{''.join(context_parts)}
{analogues_text}

Write the report now. Use SITUATION / CONTEXT / OUTLOOK headers."""

    response = await region_llm.ainvoke([{"role": "user", "content": prompt}])
    text = response.content.strip()

    # Parse into sections
    sections: dict[str, str] = {"situation": "", "context": "", "outlook": ""}
    current = None
    for line in text.split("\n"):
        line_upper = line.strip().upper()
        if line_upper.startswith("SITUATION"):
            current = "situation"
            continue
        elif line_upper.startswith("CONTEXT"):
            current = "context"
            continue
        elif line_upper.startswith("OUTLOOK"):
            current = "outlook"
            continue
        if current and line.strip():
            sections[current] += line.strip() + " "

    return {k: v.strip() for k, v in sections.items()}


# ---------------------------------------------------------------------------
# Deterministic query fallback (no LLM needed)
# ---------------------------------------------------------------------------

_QUERY_KEYWORDS = {
    "flight": ["flight", "aircraft", "aviation", "plane", "opensky", "airspace"],
    "maritime": ["maritime", "vessel", "ship", "shipping", "ais", "port", "naval"],
    "news": ["news", "gdelt", "article", "conflict", "protest", "attack"],
    "finance": ["finance", "market", "stock", "volume", "ticker", "trade"],
    "social": ["social", "narrative", "burst", "media", "trend"],
}

_REGION_KEYWORDS = {
    "hormuz": (26.5, 56.3), "strait": (26.5, 56.3), "iran": (35.7, 51.4),
    "taiwan": (25.0, 121.5), "china": (39.9, 116.4), "beijing": (39.9, 116.4),
    "ukraine": (50.4, 30.5), "kyiv": (50.4, 30.5), "russia": (55.8, 37.6),
    "moscow": (55.8, 37.6), "middle east": (33.0, 44.0), "iraq": (33.3, 44.4),
    "syria": (33.5, 36.3), "israel": (31.8, 35.2), "korea": (37.6, 127.0),
    "japan": (35.7, 139.7), "tokyo": (35.7, 139.7), "india": (28.6, 77.2),
    "europe": (50.0, 10.0), "africa": (5.0, 25.0), "atlantic": (35.0, -40.0),
    "pacific": (20.0, -160.0), "suez": (30.0, 32.5), "malacca": (3.0, 101.0),
    "singapore": (1.3, 103.8), "red sea": (20.0, 38.0),
}


def _build_deterministic_query_response(question: str, runs: list, convergences: list) -> dict:
    """Build a useful query response by searching signals without LLM."""
    q = question.lower()
    actions: list[dict] = []

    # Match domains
    matched_domains = []
    for domain, keywords in _QUERY_KEYWORDS.items():
        if any(kw in q for kw in keywords):
            matched_domains.append(domain)

    # Match regions
    matched_region = None
    for keyword, coords in _REGION_KEYWORDS.items():
        if keyword in q:
            matched_region = (keyword.title(), coords[0], coords[1])
            actions.append({"action": "fly_to", "lat": coords[0], "lon": coords[1]})
            break

    # Filter relevant signals
    domain_map = {
        "flight": "FlightAgent", "maritime": "MaritimeAgent",
        "news": "NewsAgent", "finance": "FinanceAgent", "social": "SocialAgent",
    }
    filtered_runs = runs
    if matched_domains:
        agent_names = [domain_map[d] for d in matched_domains if d in domain_map]
        filtered_runs = [r for r in runs if r.agent_name in agent_names]

    if matched_region:
        lat, lon = matched_region[1], matched_region[2]
        from math import radians, sin, cos, sqrt, atan2

        def _haversine(la1, lo1, la2, lo2):
            r = 6371
            dLat, dLon = radians(la2 - la1), radians(lo2 - lo1)
            a = sin(dLat / 2) ** 2 + cos(radians(la1)) * cos(radians(la2)) * sin(dLon / 2) ** 2
            return r * 2 * atan2(sqrt(a), sqrt(1 - a))

        filtered_runs = [r for r in (filtered_runs or runs) if _haversine(r.lat, r.lon, lat, lon) <= 1500]

    # Build response text
    parts = []
    total = len(runs)
    conv_count = len(convergences)

    if matched_region:
        region_name = matched_region[0]
        region_signals = len(filtered_runs)
        if region_signals > 0:
            domains_present = set()
            avg_sev = 0.0
            for r in filtered_runs:
                d = r.agent_name.replace("Agent", "").lower()
                domains_present.add(d)
                avg_sev += r.severity_score
            avg_sev = avg_sev / region_signals
            parts.append(
                f"Found {region_signals} signals near {region_name} "
                f"from {len(domains_present)} domain(s): {', '.join(sorted(domains_present))}. "
                f"Average severity: {avg_sev:.1f}/10."
            )
            top = sorted(filtered_runs, key=lambda r: r.severity_score, reverse=True)[:3]
            for r in top:
                parts.append(
                    f"  - {r.agent_name}: severity {r.severity_score:.1f} — "
                    f"{r.reasoning[:100] if r.reasoning else 'No details'}"
                )
        else:
            parts.append(f"No recent signals found near {region_name}.")
    elif matched_domains:
        for domain in matched_domains:
            agent = domain_map.get(domain, "")
            domain_runs = [r for r in runs if r.agent_name == agent]
            if domain_runs:
                avg_sev = sum(r.severity_score for r in domain_runs) / len(domain_runs)
                parts.append(f"{agent}: {len(domain_runs)} signals, avg severity {avg_sev:.1f}/10.")
                top = sorted(domain_runs, key=lambda r: r.severity_score, reverse=True)[:2]
                for r in top:
                    parts.append(
                        f"  - severity {r.severity_score:.1f} at ({r.lat:.1f}, {r.lon:.1f}): "
                        f"{r.reasoning[:80] if r.reasoning else 'N/A'}"
                    )
            else:
                parts.append(f"{agent}: No recent signals.")
    else:
        parts.append(f"Currently tracking {total} signals across all 5 agent domains.")
        if conv_count:
            parts.append(f"{conv_count} convergence events detected recently.")
        domain_counts: dict[str, int] = {}
        for r in runs:
            d = r.agent_name.replace("Agent", "")
            domain_counts[d] = domain_counts.get(d, 0) + 1
        if domain_counts:
            breakdown = ", ".join(
                f"{name}: {count}" for name, count in sorted(domain_counts.items(), key=lambda x: -x[1])
            )
            parts.append(f"Signal breakdown — {breakdown}.")
        if runs:
            top = sorted(runs, key=lambda r: r.severity_score, reverse=True)[:3]
            parts.append("Top signals by severity:")
            for r in top:
                parts.append(
                    f"  - {r.agent_name} at ({r.lat:.1f}, {r.lon:.1f}): severity {r.severity_score:.1f}"
                )

    response = "\n".join(parts) if parts else f'No intelligence data matches your query: "{question}".'
    return {"response": response, "actions": actions}
