"""Base agent: shared LangGraph state, RAG enrichment, and LLM scoring."""

import asyncio
from typing import TypedDict
import json
import re
import logging
from langchain_google_genai import ChatGoogleGenerativeAI
from app.core.config import settings
from app.intelligence.rag import retrieve_historical_analogues

logger = logging.getLogger(__name__)


class AgentState(TypedDict):
    signal_id: str
    domain: str
    lat: float
    lon: float
    severity: float
    confidence: float
    raw_data: dict
    historical_context: list[dict]
    severity_score: float
    reasoning: str
    llm_enriched: bool
    agent_name: str
    created_at: str


llm = ChatGoogleGenerativeAI(
    model="gemini-2.5-pro",
    google_api_key=settings.google_api_key,
    temperature=0.1,
    convert_system_message_to_human=True,
)


async def enrich_with_rag(state: AgentState) -> AgentState:
    """Node: retrieve top-3 historical analogues from pgvector."""
    analogues = await retrieve_historical_analogues(
        lat=state["lat"],
        lon=state["lon"],
        domain=state["domain"],
        severity=state["severity"],
    )
    return {**state, "historical_context": analogues}


async def score_with_llm(state: AgentState, system_prompt: str) -> AgentState:
    """Node: LLM scores severity and writes reasoning."""
    context_str = "\n".join(
        [
            f"- {a['title']} ({a['date']}): {a['description'][:100]}"
            for a in state["historical_context"]
        ]
    )
    user_msg = f"""
Domain: {state['domain']}
Location: lat={state['lat']:.2f}, lon={state['lon']:.2f}
Raw anomaly data: {state['raw_data']}
Baseline severity score: {state['severity']:.2f}

Historical analogues from the same region:
{context_str if context_str else 'No close historical analogues found.'}

Task: Score the severity of this anomaly from 0.0 to 10.0 and write exactly 2 sentences of reasoning.
Respond ONLY in this exact JSON format:
{{"severity_score": 7.2, "reasoning": "First sentence. Second sentence."}}
"""
    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_msg},
    ]

    try:
        response = await asyncio.wait_for(llm.ainvoke(messages), timeout=15.0)
        match = re.search(r"\{.*\}", response.content, re.DOTALL)
        if match:
            parsed = json.loads(match.group())
            return {
                **state,
                "severity_score": float(parsed.get("severity_score", state["severity"] * 10)),
                "reasoning": str(parsed.get("reasoning", "Analysis complete.")),
                "llm_enriched": True,
            }
    except Exception as e:
        logger.error(f"LLM scoring error: {e}")

    # Deterministic fallback if LLM fails/times out
    return {
        **state,
        "severity_score": _deterministic_severity(state),
        "reasoning": _deterministic_reasoning(state),
        "llm_enriched": False,
    }


def _deterministic_severity(state: dict) -> float:
    """Convert 0-1 severity to 0-10 score using the raw anomaly data."""
    base = state["severity"] * 10
    raw = state.get("raw_data", {})

    if raw.get("heading_delta", 0) > 90:
        base = min(10, base + 1.0)
    if raw.get("cluster_size", 0) > 20:
        base = min(10, base + 1.0)
    if abs(raw.get("volume_zscore", 0)) > 3.0:
        base = min(10, base + 0.5)
    if raw.get("burst_score", 0) > 3.0:
        base = min(10, base + 0.5)

    return round(base, 1)


def _deterministic_reasoning(state: dict) -> str:
    """Generate useful reasoning without LLM. Template-based but data-specific."""
    domain = state["domain"]
    sev = state["severity"]
    raw = state.get("raw_data", {})
    lat, lon = state["lat"], state["lon"]

    sev_word = "minor" if sev < 0.3 else "moderate" if sev < 0.6 else "significant" if sev < 0.8 else "severe"

    if domain == "flight":
        anomaly = raw.get("anomaly_type", "unknown")
        if anomaly == "heading_change":
            return (
                f"Aircraft heading deviation of {raw.get('heading_delta', '?')}° detected at "
                f"{lat:.1f}°N {lon:.1f}°E. This represents a {sev_word} departure from the "
                f"standard flight corridor for this airspace sector."
            )
        elif anomaly == "adsb_blackout":
            return (
                f"ADS-B transponder signal lost for {raw.get('consecutive_misses', '?')} "
                f"consecutive polling cycles over open water at {lat:.1f}°N {lon:.1f}°E. "
                f"Transponder blackouts in this region warrant attention."
            )
        else:
            return (
                f"Flight anomaly ({anomaly}) detected at {lat:.1f}°N {lon:.1f}°E. "
                f"Deviation is {sev_word} relative to 7-day baseline."
            )

    elif domain == "news":
        return (
            f"News cluster of {raw.get('cluster_size', '?')} articles detected near "
            f"{lat:.1f}°N {lon:.1f}°E. Average media tone is {raw.get('avg_tone', '?')}, "
            f"indicating {sev_word} instability signal. "
            f"Article density is elevated compared to baseline for this region."
        )

    elif domain == "maritime":
        anomaly = raw.get("anomaly_type", "unknown")
        if anomaly == "unusual_clustering":
            return (
                f"Unusual vessel clustering detected: {raw.get('vessel_count', '?')} vessels "
                f"stationary in a concentrated area near {lat:.1f}°N {lon:.1f}°E. "
                f"This pattern is {sev_word} for this shipping corridor."
            )
        elif anomaly == "chokepoint_anomaly":
            return (
                f"Anomalous vessel behavior in strategic chokepoint near {lat:.1f}°N {lon:.1f}°E. "
                f"Speed over ground: {raw.get('sog', '?')} knots. "
                f"Chokepoint activity at this level is {sev_word}."
            )
        else:
            return (
                f"Maritime anomaly ({anomaly}) at {lat:.1f}°N {lon:.1f}°E. "
                f"Vessel behavior is {sev_word} for this corridor."
            )

    elif domain == "finance":
        return (
            f"Volume spike on {raw.get('ticker', '?')} — z-score {raw.get('volume_zscore', '?')}. "
            f"Current volume is {raw.get('current_volume', '?')} vs mean {raw.get('mean_volume', '?')}. "
            f"This is a {sev_word} deviation from the 30-period baseline, suggesting "
            f"unusual market attention to the {raw.get('region', 'associated')} region."
        )

    elif domain == "social":
        return (
            f"Narrative velocity spike detected — keyword burst score "
            f"{raw.get('burst_score', '?')}σ for '{raw.get('keyword_cluster', '?')[:50]}' "
            f"in {raw.get('country', 'the target region')}. {sev_word.capitalize()} media "
            f"acceleration compared to rolling baseline."
        )

    return f"Anomaly detected in {domain} domain at {lat:.1f}°N {lon:.1f}°E. Severity: {sev_word}."
