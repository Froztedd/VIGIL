"""Agent subscriber: routes Redis signals to the correct specialist agents."""

import asyncio
import json
import logging
from app.core.redis_client import (
    get_redis,
    CHANNEL_FLIGHTS,
    CHANNEL_NEWS,
    CHANNEL_MARITIME,
    CHANNEL_FINANCE,
    CHANNEL_SOCIAL,
)
from app.agents.flight_agent import run_agent as run_flight
from app.agents.news_agent import run_agent as run_news
from app.agents.maritime_agent import run_agent as run_maritime
from app.agents.finance_agent import run_agent as run_finance
from app.agents.social_agent import run_agent as run_social

logger = logging.getLogger(__name__)

AGENT_MAP = {
    CHANNEL_FLIGHTS: run_flight,
    CHANNEL_NEWS: run_news,
    CHANNEL_MARITIME: run_maritime,
    CHANNEL_FINANCE: run_finance,
    CHANNEL_SOCIAL: run_social,
}


async def run_all_subscribers():
    """Subscribe to all 5 ingestion channels and route signals to agents."""
    logger.info("Agent subscriber starting — listening on all channels")
    redis = await get_redis()
    pubsub = redis.pubsub()
    await pubsub.subscribe(*AGENT_MAP.keys())

    async for message in pubsub.listen():
        if message["type"] != "message":
            continue
        channel = message["channel"]
        try:
            signal = json.loads(message["data"])
            agent_fn = AGENT_MAP.get(channel)
            if agent_fn:
                asyncio.create_task(agent_fn(signal))
        except json.JSONDecodeError as e:
            logger.error(f"Invalid JSON on {channel}: {e}")
        except Exception as e:
            logger.error(f"Subscriber error on {channel}: {e}")
