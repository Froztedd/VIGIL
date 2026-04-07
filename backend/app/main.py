"""VIGIL Intelligence Platform — FastAPI main application."""

import asyncio
import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.core.database import init_db
from app.api.ws import router as ws_router, redis_to_ws_bridge
from app.api.signals import router as signals_router
from app.api.advanced import router as advanced_router
from app.agents.subscriber import run_all_subscribers
from app.intelligence.convergence_engine import run_convergence_loop
from app.ingestion.opensky import run_forever as opensky_loop
from app.ingestion.gdelt import run_forever as gdelt_loop
from app.ingestion.aisstream import run_forever as ais_loop
from app.ingestion.finance import run_forever as finance_loop
from app.ingestion.social import run_forever as social_loop

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
)
# Suppress noisy third-party loggers
for _noisy in ["yfinance", "yfinance.base", "yfinance.utils", "yfinance.ticker",
               "yfinance.cache", "peewee", "urllib3.connectionpool"]:
    logging.getLogger(_noisy).setLevel(logging.CRITICAL)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("VIGIL starting up...")
    await init_db()
    logger.info("Database initialized")

    # Warm up Ollama (pre-load model)
    try:
        from app.agents.base_agent import llm
        asyncio.create_task(llm.ainvoke([{"role": "user", "content": "Hello"}]))
        logger.info("Ollama warmup sent")
    except Exception as e:
        logger.warning(f"Ollama warmup failed (non-fatal): {e}")

    # Start all background tasks
    asyncio.create_task(opensky_loop())
    asyncio.create_task(gdelt_loop())
    asyncio.create_task(ais_loop())
    if settings.enable_finance_agent:
        asyncio.create_task(finance_loop())
    if settings.enable_social_agent:
        asyncio.create_task(social_loop())
    asyncio.create_task(run_all_subscribers())
    asyncio.create_task(run_convergence_loop())
    asyncio.create_task(redis_to_ws_bridge())

    logger.info("All background workers launched")
    yield
    logger.info("VIGIL shutting down...")


app = FastAPI(
    title="VIGIL Intelligence API",
    description="Real-time global intelligence convergence platform",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url, "http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(ws_router)
app.include_router(signals_router, prefix="/api")
app.include_router(advanced_router, prefix="/api")
