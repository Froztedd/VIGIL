"""LLM-powered situational briefing generator."""

import logging
from langchain_google_genai import ChatGoogleGenerativeAI
from app.core.config import settings

logger = logging.getLogger(__name__)

llm = ChatGoogleGenerativeAI(
    model="gemini-2.5-pro",
    google_api_key=settings.google_api_key,
    temperature=0.2,
)


async def generate_briefing(cluster: list, consensus_score: float, severity: str) -> str:
    """Generate a 3-sentence situational briefing from all contributing agent outputs."""
    try:
        agent_summaries = "\n".join(
            [
                f"- {r.agent_name} (score {r.severity_score:.1f}): {r.reasoning}"
                for r in cluster
            ]
        )
        prompt = f"""You are VIGIL's intelligence briefing system. Multiple independent agents have
detected correlated anomalies. Produce a 3-sentence executive briefing. Be factual, direct,
and geopolitically literate. Do not speculate beyond the data provided.

Consensus score: {consensus_score:.1f}/10 — Severity: {severity}
Contributing agent findings:
{agent_summaries}

Write the 3-sentence briefing now:"""

        response = await llm.ainvoke([{"role": "user", "content": prompt}])
        return response.content.strip()
    except Exception as e:
        logger.error(f"Briefing generation error: {e}")
        return (
            f"VIGIL convergence alert: {severity} severity detected with consensus score "
            f"{consensus_score:.1f}/10. Multiple agents have flagged correlated anomalies in "
            f"this region across {len(cluster)} independent data streams. "
            f"Manual analysis recommended."
        )
