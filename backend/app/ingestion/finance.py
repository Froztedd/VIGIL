"""Financial market data ingestion — Finnhub API (primary) with yfinance fallback."""

import asyncio
import json
import uuid
import logging
from datetime import datetime, timezone
import httpx
import numpy as np
from app.core.redis_client import (
    get_redis,
    CHANNEL_FINANCE,
    publish_system_log,
    write_worker_heartbeat,
)
from app.core.config import settings
from app.ingestion.scoring import compute_anomaly_severity

logger = logging.getLogger(__name__)

POLL_INTERVAL = 300  # 5 minutes
FINNHUB_QUOTE_URL = "https://finnhub.io/api/v1/quote"

# Redis key for storing historical price snapshots for z-score computation
PRICE_HISTORY_KEY = "vigil:finance_history"
PRICE_HISTORY_TTL = 86400  # 24 hours

# Ticker → geopolitical region mapping
TICKER_REGIONS = {
    "XLE": {"name": "Gulf of Arabia", "lat": 25.0, "lon": 54.0},
    "ITA": {"name": "Washington DC (Global Conflict)", "lat": 38.9, "lon": -77.0},
    "BDRY": {"name": "Singapore Strait", "lat": 1.3, "lon": 103.8},
    "VNM": {"name": "Ho Chi Minh City", "lat": 10.8, "lon": 106.7},
    "EGPT": {"name": "Cairo", "lat": 30.1, "lon": 31.2},
    "TUR": {"name": "Istanbul", "lat": 41.0, "lon": 29.0},
    "USO": {"name": "Strait of Hormuz", "lat": 26.6, "lon": 56.3},
    "EWZ": {"name": "Brazil", "lat": -15.8, "lon": -47.9},
    "FXI": {"name": "China Large-Cap", "lat": 39.9, "lon": 116.4},
    "EWJ": {"name": "Japan", "lat": 35.7, "lon": 139.7},
    "GLD": {"name": "Gold (Global Risk)", "lat": 40.7, "lon": -74.0},
}


async def run_forever():
    """Main loop: poll Finnhub (or yfinance fallback) for price anomalies."""
    logger.info("Finance ingestion worker starting")
    await publish_system_log("Finance", "system", "Finance ingestion worker starting")
    redis = await get_redis()

    use_finnhub = bool(settings.finnhub_api_key)
    if use_finnhub:
        logger.info("Finance worker: Using Finnhub API (primary)")
    else:
        logger.info("Finance worker: No FINNHUB_API_KEY set, falling back to yfinance")

    while True:
        try:
            if use_finnhub:
                published = await poll_finnhub(redis)
                had_market_data = published >= 0  # -1 signals total failure
                if published == -1:
                    published = 0
            else:
                published, had_market_data = await poll_tickers_yfinance(redis)

            await write_worker_heartbeat(
                worker="finance",
                status="active" if had_market_data else "market_closed",
                last_signal_count=published,
                meta={"source": "finnhub" if use_finnhub else "yfinance"},
            )
        except Exception as e:
            logger.error(f"Finance poll error: {e}")
            await write_worker_heartbeat(
                worker="finance",
                status="error",
                last_signal_count=0,
                last_error=str(e)[:200],
            )

        await asyncio.sleep(POLL_INTERVAL)


async def poll_finnhub(redis) -> int:
    """Poll Finnhub for all tracked tickers and detect price anomalies.
    Returns number of signals published, or -1 on total failure."""
    published = 0
    success_count = 0

    async with httpx.AsyncClient(timeout=15.0) as client:
        for ticker_symbol, region in TICKER_REGIONS.items():
            try:
                resp = await client.get(
                    FINNHUB_QUOTE_URL,
                    params={"symbol": ticker_symbol, "token": settings.finnhub_api_key},
                )
                if resp.status_code == 429:
                    logger.warning("Finnhub rate limit hit, pausing ticker poll")
                    await asyncio.sleep(5)
                    continue
                if resp.status_code != 200:
                    continue

                data = resp.json()
                current_price = data.get("c", 0)  # Current price
                prev_close = data.get("pc", 0)     # Previous close
                high = data.get("h", 0)             # Day high
                low = data.get("l", 0)              # Day low

                if not current_price or not prev_close:
                    continue

                success_count += 1

                # Store price snapshot for z-score computation
                history_key = f"{PRICE_HISTORY_KEY}:{ticker_symbol}"
                await redis.lpush(history_key, str(current_price))
                await redis.ltrim(history_key, 0, 99)  # Keep last 100 snapshots
                await redis.expire(history_key, PRICE_HISTORY_TTL)

                # Price change percentage
                pct_change = ((current_price - prev_close) / prev_close) * 100

                # Day range volatility
                day_range_pct = ((high - low) / prev_close) * 100 if prev_close else 0

                # Compute z-score from stored price history
                raw_history = await redis.lrange(history_key, 0, -1)
                prices = [float(p) for p in raw_history if p]

                if len(prices) >= 5:
                    arr = np.array(prices)
                    mean_p = np.mean(arr)
                    std_p = np.std(arr)
                    z_score = (current_price - mean_p) / (std_p + 0.01)
                else:
                    # With fewer snapshots, use percent change as proxy
                    z_score = pct_change / 1.0  # 1% = 1 z-score equiv

                if abs(z_score) > 1.5 or abs(pct_change) > 2.0:
                    severity = await compute_anomaly_severity(
                        region["lat"], region["lon"],
                        event_weight=abs(z_score)
                    )
                    severity = max(severity, min(1.0, (abs(z_score) - 1.0) / 3.0))

                    if severity > 0.05:
                        direction = "up" if pct_change > 0 else "down"
                        signal = {
                            "id": str(uuid.uuid4()),
                            "domain": "finance",
                            "lat": region["lat"],
                            "lon": region["lon"],
                            "severity": round(severity, 3),
                            "confidence": round(min(0.95, 0.5 + abs(z_score) / 10), 2),
                            "raw_data": {
                                "ticker": ticker_symbol,
                                "region": region["name"],
                                "price": round(current_price, 2),
                                "pct_change": round(pct_change, 2),
                                "direction": direction,
                                "day_range_pct": round(day_range_pct, 2),
                                "z_score": round(z_score, 2),
                                "anomaly_type": "price_anomaly",
                            },
                            "created_at": datetime.now(timezone.utc).isoformat(),
                        }
                        await redis.publish(CHANNEL_FINANCE, json.dumps(signal))
                        logger.info(f"Finance anomaly: {ticker_symbol} {direction} {pct_change:.1f}% z={z_score:.2f}")
                        await publish_system_log("Finance", "warning", f"Finance anomaly: {ticker_symbol} {direction} {pct_change:.1f}% in {region['name']}")
                        published += 1

                # Small delay between ticker requests to stay well under Finnhub rate limit
                await asyncio.sleep(0.5)

            except Exception as e:
                logger.error(f"Error fetching {ticker_symbol} from Finnhub: {e}")

    if success_count == 0:
        return -1

    if published > 0:
        await publish_system_log("Finance", "info", f"Scanned {success_count} tickers, {published} anomalies detected")

    return published


async def poll_tickers_yfinance(redis):
    """Fallback: poll yfinance for volume anomalies (works during market hours only)."""
    import yfinance as yf

    loop = asyncio.get_event_loop()
    published = 0
    had_market_data = False

    for ticker_symbol, region in TICKER_REGIONS.items():
        try:
            result = await loop.run_in_executor(None, fetch_ticker_data, ticker_symbol)
            if result is None:
                continue
            had_market_data = True

            z_score, current_vol, mean_vol = result

            if abs(z_score) > 1.5:
                severity = await compute_anomaly_severity(
                    region["lat"], region["lon"],
                    event_weight=abs(z_score)
                )
                severity = max(severity, min(1.0, (abs(z_score) - 1.5) / 3.0))

                if severity > 0.05:
                    signal = {
                        "id": str(uuid.uuid4()),
                        "domain": "finance",
                        "lat": region["lat"],
                        "lon": region["lon"],
                        "severity": round(severity, 3),
                        "confidence": round(min(0.95, 0.5 + abs(z_score) / 10), 2),
                        "raw_data": {
                            "ticker": ticker_symbol,
                            "region": region["name"],
                            "volume_zscore": round(z_score, 2),
                            "current_volume": int(current_vol),
                            "mean_volume": int(mean_vol),
                            "anomaly_type": "volume_spike",
                        },
                        "created_at": datetime.now(timezone.utc).isoformat(),
                    }
                    await redis.publish(CHANNEL_FINANCE, json.dumps(signal))
                    logger.info(f"Finance anomaly: {ticker_symbol} z={z_score:.2f}")
                    await publish_system_log("Finance", "warning", f"Finance anomaly: {ticker_symbol} z-score={z_score:.2f} in {region['name']}")
                    published += 1

        except Exception as e:
            logger.error(f"Error processing {ticker_symbol}: {e}")

    return published, had_market_data


def fetch_ticker_data(symbol: str):
    """Fetch ticker data and compute volume z-score. Runs in thread pool."""
    import yfinance as yf
    import requests

    try:
        session = requests.Session()
        session.headers.update({
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                          "AppleWebKit/537.36 (KHTML, like Gecko) "
                          "Chrome/120.0.0.0 Safari/537.36",
            "Accept": "application/json",
        })
        ticker = yf.Ticker(symbol, session=session)

        # Try intraday first, fall back to daily if markets are closed/weekend
        hist = ticker.history(period="5d", interval="5m")
        if hist.empty or len(hist) < 10:
            hist = ticker.history(period="1mo", interval="1d")

        if hist.empty or len(hist) < 5:
            logger.debug(f"{symbol}: No data returned (markets may be closed)")
            return None

        volumes = hist["Volume"].values
        volumes = volumes[volumes > 0]  # Filter zero-volume bars

        if len(volumes) < 5:
            return None

        # EMA-based z-score for adaptive volatility detection
        window = min(30, len(volumes) - 1)
        recent = volumes[-window:]
        current_vol = volumes[-1]

        # Compute EMA mean: alpha = 2 / (window + 1) gives recent data more weight
        alpha = 2.0 / (len(recent) + 1)
        ema_mean = recent[0]
        ema_var = 0.0
        for v in recent[1:-1] if len(recent) > 1 else []:
            ema_mean = alpha * v + (1 - alpha) * ema_mean
            ema_var = alpha * (v - ema_mean) ** 2 + (1 - alpha) * ema_var
        ema_std = float(np.sqrt(ema_var)) if ema_var > 0 else 1.0

        z_score = (current_vol - ema_mean) / (ema_std + 1)

        return z_score, current_vol, ema_mean

    except Exception as e:
        logger.debug(f"{symbol}: fetch error: {e}")
        return None
