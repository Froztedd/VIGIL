"""WebSocket manager: bridges Redis pub/sub to connected browser clients."""

import asyncio
import json
import logging
from fastapi import WebSocket, WebSocketDisconnect, APIRouter
from app.core.redis_client import get_redis, CHANNEL_AGENTS, CHANNEL_CONVERGENCE, CHANNEL_SYSTEM_LOGS

logger = logging.getLogger(__name__)

router = APIRouter()


class ConnectionManager:
    def __init__(self):
        self.active: list[WebSocket] = []

    async def connect(self, ws: WebSocket):
        await ws.accept()
        self.active.append(ws)
        logger.info(f"WebSocket connected. Total: {len(self.active)}")

    def disconnect(self, ws: WebSocket):
        if ws in self.active:
            self.active.remove(ws)
        logger.info(f"WebSocket disconnected. Total: {len(self.active)}")

    async def broadcast(self, message: str):
        dead = []
        for ws in self.active:
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            if ws in self.active:
                self.active.remove(ws)


manager = ConnectionManager()


async def redis_to_ws_bridge():
    """Background task: forward all Redis convergence/agent events to WebSocket clients."""
    logger.info("Redis→WebSocket bridge starting")
    redis = await get_redis()
    pubsub = redis.pubsub()
    await pubsub.subscribe(CHANNEL_CONVERGENCE, CHANNEL_AGENTS, CHANNEL_SYSTEM_LOGS)

    async for message in pubsub.listen():
        if message["type"] == "message":
            await manager.broadcast(message["data"])


@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)
