"""Flight Intelligence Agent — analyzes aviation anomalies."""

import uuid
import json
import logging
from datetime import datetime, timezone
from langgraph.graph import StateGraph, END
from app.agents.base_agent import AgentState, enrich_with_rag, score_with_llm
from app.core.database import AsyncSessionLocal
from app.core.models import AgentRun
from app.core.redis_client import get_redis, CHANNEL_AGENTS
from app.core.redis_client import publish_system_log

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """You are the VIGIL Flight Intelligence Agent. You analyze aviation anomalies including unusual heading
changes, velocity spikes, ADS-B blackouts, and flight path deviations. You assess whether an anomaly
represents routine turbulence avoidance, mechanical issues, security incidents, or potential conflict
indicators. Consider historical precedents and the geopolitical context of the region. Be concise
and analytical. Never speculate beyond the data."""

AGENT_NAME = "FlightAgent"


async def _enrich(state: AgentState) -> AgentState:
    return await enrich_with_rag(state)


async def _score(state: AgentState) -> AgentState:
    return await score_with_llm(state, SYSTEM_PROMPT)


async def _publish(state: AgentState) -> AgentState:
    run_id = str(uuid.uuid4())
    agent_run = AgentRun(
        id=run_id,
        signal_id=state["signal_id"],
        agent_name=AGENT_NAME,
        lat=state["lat"],
        lon=state["lon"],
        severity_score=state["severity_score"],
        confidence=state["confidence"],
        reasoning=state["reasoning"],
        llm_enriched=bool(state.get("llm_enriched", False)),
        top_analogues=state["historical_context"],
        created_at=datetime.utcnow(),
    )
    async with AsyncSessionLocal() as session:
        session.add(agent_run)
        await session.commit()

    redis = await get_redis()
    payload = {
        "type": "agent_run",
        "id": run_id,
        "signal_id": state["signal_id"],
        "agent_name": AGENT_NAME,
        "lat": state["lat"],
        "lon": state["lon"],
        "severity_score": state["severity_score"],
        "confidence": state["confidence"],
        "reasoning": state["reasoning"],
        "llm_enriched": bool(state.get("llm_enriched", False)),
        "top_analogues": state["historical_context"],
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await redis.publish(CHANNEL_AGENTS, json.dumps(payload))
    await publish_system_log(AGENT_NAME, "info", f"AGENT[{AGENT_NAME}] :: Processed signal {state['signal_id'][:8]}... severity={state['severity_score']:.1f}")
    return state


# Build LangGraph
workflow = StateGraph(AgentState)
workflow.add_node("enrich", _enrich)
workflow.add_node("score", _score)
workflow.add_node("publish", _publish)
workflow.set_entry_point("enrich")
workflow.add_edge("enrich", "score")
workflow.add_edge("score", "publish")
workflow.add_edge("publish", END)
graph = workflow.compile()


async def run_agent(signal: dict) -> None:
    """Run the flight agent graph on a signal."""
    try:
        initial_state: AgentState = {
            "signal_id": signal["id"],
            "domain": signal["domain"],
            "lat": signal["lat"],
            "lon": signal["lon"],
            "severity": signal["severity"],
            "confidence": signal["confidence"],
            "raw_data": signal.get("raw_data", {}),
            "historical_context": [],
            "severity_score": 0.0,
            "reasoning": "",
            "llm_enriched": False,
            "agent_name": AGENT_NAME,
            "created_at": signal.get("created_at", datetime.now(timezone.utc).isoformat()),
        }
        await graph.ainvoke(initial_state)
        logger.info(f"{AGENT_NAME} processed signal {signal['id']}")
    except Exception as e:
        logger.error(f"{AGENT_NAME} error: {e}")
