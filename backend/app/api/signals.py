"""REST endpoints for frontend initial state and data queries."""

import logging
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.models import AgentRun, ConvergenceEvent, AgentCredibility
from app.core.redis_client import get_worker_heartbeats

logger = logging.getLogger(__name__)

router = APIRouter()


@router.get("/signals/recent")
async def get_recent_signals(limit: int = 50, db: AsyncSession = Depends(get_db)):
    """Returns last N agent runs from PostgreSQL."""
    result = await db.execute(
        select(AgentRun)
        .order_by(AgentRun.created_at.desc())
        .limit(limit)
    )
    runs = result.scalars().all()
    return [
        {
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
        for r in runs
    ]


@router.get("/convergence/recent")
async def get_recent_convergence(limit: int = 20, db: AsyncSession = Depends(get_db)):
    """Returns last N convergence events."""
    result = await db.execute(
        select(ConvergenceEvent)
        .order_by(ConvergenceEvent.created_at.desc())
        .limit(limit)
    )
    events = result.scalars().all()
    return [
        {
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
        for e in events
    ]


@router.get("/convergence/{event_id}")
async def get_convergence_detail(event_id: str, db: AsyncSession = Depends(get_db)):
    """Returns full detail for one convergence event including briefing."""
    result = await db.execute(
        select(ConvergenceEvent).where(ConvergenceEvent.id == event_id)
    )
    event = result.scalar_one_or_none()
    if not event:
        return {"error": "Not found"}

    # Fetch contributing agent runs
    contributing_signals = []
    if event.contributing_agent_runs:
        for run_id in event.contributing_agent_runs:
            run_result = await db.execute(
                select(AgentRun).where(AgentRun.id == run_id)
            )
            run = run_result.scalar_one_or_none()
            if run:
                contributing_signals.append({
                    "agent": run.agent_name,
                    "lat": run.lat,
                    "lon": run.lon,
                    "reasoning": run.reasoning,
                    "severity_score": run.severity_score,
                })

    return {
        "type": "convergence",
        "id": event.id,
        "lat": event.lat,
        "lon": event.lon,
        "consensus_score": event.consensus_score,
        "severity": event.severity,
        "contributing_domains": event.contributing_domains or [],
        "contributing_signals": contributing_signals,
        "briefing": event.briefing,
        "resolved": event.resolved,
        "created_at": event.created_at.isoformat() if event.created_at else None,
    }


@router.get("/agents/status")
async def get_agents_status(db: AsyncSession = Depends(get_db)):
    """Returns credibility weights and last-run timestamp per agent."""
    cred_result = await db.execute(select(AgentCredibility))
    creds = cred_result.scalars().all()

    agent_names = ["FlightAgent", "NewsAgent", "MaritimeAgent", "FinanceAgent", "SocialAgent"]
    status = {}

    for name in agent_names:
        # Get last run time
        last_run_result = await db.execute(
            select(AgentRun.created_at)
            .where(AgentRun.agent_name == name)
            .order_by(AgentRun.created_at.desc())
            .limit(1)
        )
        last_run = last_run_result.scalar_one_or_none()

        cred = next((c for c in creds if c.agent_name == name), None)
        status[name] = {
            "credibility_weight": cred.credibility_weight if cred else 1.0,
            "total_signals": cred.total_signals if cred else 0,
            "last_run": last_run.isoformat() if last_run else None,
            "online": True,
        }

    return status


@router.get("/agents/health")
async def get_agents_health(db: AsyncSession = Depends(get_db)):
    """Return worker heartbeat + last-run for each agent/source."""
    worker_to_agent = {
        "flight": "FlightAgent",
        "news": "NewsAgent",
        "maritime": "MaritimeAgent",
        "finance": "FinanceAgent",
        "social": "SocialAgent",
    }
    heartbeats = await get_worker_heartbeats()

    agents = {}
    for worker, agent_name in worker_to_agent.items():
        hb = heartbeats.get(worker, {})
        last_run_result = await db.execute(
            select(AgentRun.created_at)
            .where(AgentRun.agent_name == agent_name)
            .order_by(AgentRun.created_at.desc())
            .limit(1)
        )
        last_run = last_run_result.scalar_one_or_none()
        agents[agent_name] = {
            "worker": worker,
            "worker_status": hb.get("status", "offline"),
            "last_poll": hb.get("last_poll"),
            "last_signal_count": hb.get("last_signal_count", 0),
            "last_error": hb.get("last_error"),
            "meta": hb.get("meta", {}),
            "last_run": last_run.isoformat() if last_run else None,
            "is_online": hb.get("status") in {"active", "market_closed", "throttled"},
        }

    return {
        "agents": agents,
        "sources": heartbeats,
        "timestamp": datetime.utcnow().isoformat(),
    }


@router.get("/health")
async def health_check(db: AsyncSession = Depends(get_db)):
    """Health check endpoint."""
    cutoff = datetime.utcnow() - timedelta(hours=24)
    count_result = await db.execute(
        select(func.count(AgentRun.id)).where(AgentRun.created_at >= cutoff)
    )
    signals_24h = count_result.scalar() or 0

    return {
        "status": "ok",
        "agents": 5,
        "signals_24h": signals_24h,
    }
