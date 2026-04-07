"""RAG retrieval using pgvector for historical crisis analogues."""

import logging
from sentence_transformers import SentenceTransformer
from sqlalchemy import text
from app.core.database import AsyncSessionLocal

logger = logging.getLogger(__name__)

_model: SentenceTransformer | None = None


def get_embedder() -> SentenceTransformer:
    global _model
    if _model is None:
        _model = SentenceTransformer("all-MiniLM-L6-v2")
    return _model


async def retrieve_historical_analogues(
    lat: float,
    lon: float,
    domain: str,
    severity: float,
    top_k: int = 3,
) -> list[dict]:
    """
    Retrieve top_k most similar historical crisis events using pgvector cosine similarity.
    """
    try:
        embedder = get_embedder()
        query_text = f"{domain} anomaly at coordinates {lat:.1f} {lon:.1f} severity {severity:.2f}"
        query_vector = embedder.encode(query_text).tolist()

        async with AsyncSessionLocal() as session:
            result = await session.execute(
                text("""
                    SELECT id, title, description, lat, lon, domain, severity, date,
                           1 - (embedding <=> CAST(:qvec AS vector)) AS similarity
                    FROM historical_crisis_events
                    ORDER BY embedding <=> CAST(:qvec AS vector)
                    LIMIT :k
                """),
                {"qvec": str(query_vector), "k": top_k},
            )
            rows = result.fetchall()

        return [
            {
                "id": r.id,
                "title": r.title,
                "description": r.description,
                "lat": r.lat,
                "lon": r.lon,
                "date": r.date,
                "similarity": round(r.similarity, 3),
            }
            for r in rows
        ]
    except Exception as e:
        logger.error(f"RAG retrieval error: {e}")
        return []
