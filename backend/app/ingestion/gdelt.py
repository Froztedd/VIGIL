"""News ingestion worker — GNews API (primary) with GDELT fallback."""

import asyncio
import json
import uuid
import logging
from datetime import datetime, timezone
from collections import defaultdict
import httpx
from haversine import haversine
from app.core.redis_client import (
    get_redis,
    CHANNEL_NEWS,
    publish_system_log,
    write_worker_heartbeat,
)
from app.core.config import settings
from app.ingestion.scoring import compute_anomaly_severity

logger = logging.getLogger(__name__)

# --- API URLs ---
GNEWS_URL = "https://gnews.io/api/v4/search"
GDELT_URL = "https://api.gdeltproject.org/api/v2/doc/doc"

POLL_INTERVAL = 1800  # 30 minutes
MAX_BACKOFF = 600
CLUSTER_RADIUS_KM = 200

CACHE_KEY = "vigil:news_article_cache"
CACHE_TTL = 7200

# Country name → (lat, lon) for geocoding GNews results
COUNTRY_COORDS = {
    "United States": (38.9, -77.0), "Russia": (55.8, 37.6), "China": (39.9, 116.4),
    "Iran": (35.7, 51.4), "North Korea": (39.0, 125.8), "South Korea": (37.6, 127.0),
    "Ukraine": (50.4, 30.5), "Israel": (31.8, 35.2), "Palestine": (31.9, 35.2),
    "Saudi Arabia": (24.7, 46.7), "Turkey": (41.0, 29.0), "Syria": (33.5, 36.3),
    "Iraq": (33.3, 44.4), "Yemen": (15.4, 44.2), "India": (28.6, 77.2),
    "Pakistan": (33.7, 73.1), "Afghanistan": (34.5, 69.2), "Taiwan": (25.0, 121.5),
    "Japan": (35.7, 139.7), "Philippines": (14.6, 121.0), "Egypt": (30.1, 31.2),
    "Libya": (32.9, 13.2), "Sudan": (15.6, 32.5), "Ethiopia": (9.0, 38.7),
    "Somalia": (2.0, 45.3), "Nigeria": (9.1, 7.5), "South Africa": (-33.9, 18.4),
    "Brazil": (-15.8, -47.9), "Mexico": (19.4, -99.1), "United Kingdom": (51.5, -0.1),
    "France": (48.9, 2.3), "Germany": (52.5, 13.4), "Poland": (52.2, 21.0),
    "Italy": (41.9, 12.5), "Spain": (40.4, -3.7), "Australia": (-33.9, 151.2),
    "Indonesia": (-6.2, 106.8), "Malaysia": (3.1, 101.7), "Singapore": (1.3, 103.8),
    "Thailand": (13.8, 100.5), "Vietnam": (21.0, 105.8), "Myanmar": (19.8, 96.2),
}

# Keyword → country matching patterns for GNews title geocoding
_GEO_PATTERNS: list[tuple[list[str], str]] = [
    (["ukraine", "kyiv", "zelensk"], "Ukraine"),
    (["russia", "moscow", "kremlin", "putin"], "Russia"),
    (["china", "beijing", "taiwan", "south china sea"], "China"),
    (["iran", "tehran", "hormuz"], "Iran"),
    (["israel", "gaza", "tel aviv", "hamas"], "Israel"),
    (["iraq", "baghdad"], "Iraq"),
    (["syria", "damascus"], "Syria"),
    (["yemen", "houthi", "sanaa"], "Yemen"),
    (["north korea", "pyongyang"], "North Korea"),
    (["india", "delhi", "mumbai"], "India"),
    (["japan", "tokyo"], "Japan"),
    (["egypt", "cairo", "suez"], "Egypt"),
    (["saudi", "riyadh"], "Saudi Arabia"),
    (["turkey", "ankara", "istanbul"], "Turkey"),
    (["pakistan", "islamabad"], "Pakistan"),
    (["nigeria", "lagos"], "Nigeria"),
    (["brazil", "brasilia"], "Brazil"),
    (["mexico", "mexico city"], "Mexico"),
]

_consecutive_failures: int = 0


async def run_forever():
    """Main loop: poll GNews (primary) or GDELT (fallback), cluster, publish."""
    logger.info("News ingestion worker starting")
    await asyncio.sleep(10)
    await publish_system_log("News", "system", "News ingestion worker starting")
    redis = await get_redis()

    use_gnews = bool(settings.gnews_api_key)
    if use_gnews:
        logger.info("News worker: Using GNews API (primary)")
    else:
        logger.info("News worker: No GNEWS_API_KEY set, falling back to GDELT")

    async with httpx.AsyncClient(timeout=30.0) as client:
        while True:
            global _consecutive_failures
            try:
                if use_gnews:
                    articles = await _poll_gnews(client, redis)
                else:
                    articles = await _poll_gdelt(client, redis)

                if articles is not None:
                    _consecutive_failures = 0
                    if articles:
                        await redis.setex(CACHE_KEY, CACHE_TTL, json.dumps(articles))
                    published = await process_articles(articles, redis)
                    await write_worker_heartbeat(
                        worker="news",
                        status="active",
                        last_signal_count=published,
                        meta={"articles": len(articles), "source": "gnews" if use_gnews else "gdelt"},
                    )
                else:
                    # API failed — try cache
                    _consecutive_failures += 1
                    cached = await _get_cached_articles(redis)
                    published = 0
                    if cached:
                        published = await process_articles(cached, redis)
                    backoff = min(MAX_BACKOFF, 60 * (2 ** min(_consecutive_failures, 4)))
                    await write_worker_heartbeat(
                        worker="news",
                        status="throttled" if _consecutive_failures > 1 else "active",
                        last_signal_count=published,
                        last_error="api_failure",
                        meta={"backoff_seconds": backoff},
                    )
                    await asyncio.sleep(backoff)
                    continue
            except Exception as e:
                logger.error(f"News poll error: {e}")
                cached = await _get_cached_articles(redis)
                published = 0
                if cached:
                    try:
                        published = await process_articles(cached, redis)
                    except Exception:
                        pass
                await write_worker_heartbeat(
                    worker="news",
                    status="error",
                    last_signal_count=published,
                    last_error=str(e)[:200],
                )

            await asyncio.sleep(POLL_INTERVAL)


async def _poll_gnews(client: httpx.AsyncClient, redis) -> list | None:
    """Fetch articles from GNews API. Returns list of normalized articles or None on failure."""
    queries = ["military conflict", "geopolitical crisis protest"]
    all_articles = []

    for q in queries:
        params = {
            "q": q,
            "lang": "en",
            "max": "10",
            "apikey": settings.gnews_api_key,
        }
        try:
            resp = await client.get(GNEWS_URL, params=params)
            if resp.status_code == 200:
                data = resp.json()
                for art in data.get("articles", []):
                    title = art.get("title", "")
                    # Geocode from title keywords
                    lat, lon = _geocode_title(title, art.get("source", {}).get("name", ""))
                    if lat is not None:
                        all_articles.append({
                            "lat": lat,
                            "lon": lon,
                            "title": title,
                            "url": art.get("url", ""),
                            "tone": -3.0,  # GNews doesn't provide tone; assume mildly negative for conflict queries
                            "domain_name": art.get("source", {}).get("name", ""),
                        })
            elif resp.status_code == 403:
                logger.warning("GNews API key invalid or quota exceeded")
                return None
            else:
                logger.warning(f"GNews returned {resp.status_code}")
        except Exception as e:
            logger.error(f"GNews fetch error: {e}")
        await asyncio.sleep(2)  # Small delay between queries

    if all_articles:
        logger.info(f"GNews: fetched {len(all_articles)} geo-located articles")
        await publish_system_log("News", "info", f"Fetched {len(all_articles)} news articles from GNews")
    return all_articles


def _geocode_title(title: str, source_name: str) -> tuple[float | None, float | None]:
    """Best-effort geocoding from article title/source using keyword matching."""
    text = (title + " " + source_name).lower()
    for keywords, country in _GEO_PATTERNS:
        if any(kw in text for kw in keywords):
            coords = COUNTRY_COORDS.get(country)
            if coords:
                return coords
    return None, None


async def _poll_gdelt(client: httpx.AsyncClient, redis) -> list | None:
    """Fallback: poll GDELT API. Returns list of normalized articles or None on failure."""
    params = {
        "query": "conflict OR military OR protest OR attack",
        "mode": "artlist",
        "maxrecords": "250",
        "format": "json",
        "timespan": "15min",
    }
    resp = await client.get(GDELT_URL, params=params)
    if resp.status_code == 429:
        logger.warning("GDELT returned 429")
        return None
    if resp.status_code != 200:
        logger.warning(f"GDELT returned {resp.status_code}")
        return None

    text = resp.text.strip()
    if not text or text.startswith("<"):
        return []

    try:
        data = resp.json()
    except Exception:
        return []

    articles = []
    for article in data.get("articles", []) or []:
        lat = article.get("sourcelat")
        lon = article.get("sourcelon")
        if lat is None or lon is None:
            continue
        try:
            lat, lon = float(lat), float(lon)
        except (ValueError, TypeError):
            continue
        if abs(lat) < 0.01 and abs(lon) < 0.01:
            continue

        tone = article.get("tone", 0)
        if isinstance(tone, str):
            try:
                tone = float(tone)
            except ValueError:
                tone = 0

        articles.append({
            "lat": lat, "lon": lon,
            "title": article.get("title", ""),
            "url": article.get("url", ""),
            "tone": tone,
            "domain_name": article.get("domain", ""),
        })
    return articles


async def _get_cached_articles(redis) -> list:
    raw = await redis.get(CACHE_KEY)
    if raw:
        try:
            return json.loads(raw)
        except Exception:
            return []
    return []


async def process_articles(articles: list, redis):
    """Process normalized articles into geo-clustered signals."""
    geo_events = []

    for article in articles:
        # Support both normalized (lat/lon) and GDELT-raw (sourcelat/sourcelon) keys
        lat = article.get("lat") or article.get("sourcelat")
        lon = article.get("lon") or article.get("sourcelon")
        if lat is None or lon is None:
            continue

        try:
            lat = float(lat)
            lon = float(lon)
        except (ValueError, TypeError):
            continue

        if abs(lat) < 0.01 and abs(lon) < 0.01:
            continue

        tone = article.get("tone", 0)
        if isinstance(tone, str):
            try:
                tone = float(tone)
            except ValueError:
                tone = 0

        geo_events.append({
            "lat": lat,
            "lon": lon,
            "title": article.get("title", ""),
            "url": article.get("url", ""),
            "tone": tone,
            "domain_name": article.get("domain_name") or article.get("domain", ""),
        })

    if not geo_events:
        return 0

    # Cluster events within CLUSTER_RADIUS_KM
    clusters = cluster_events(geo_events)

    published = 0
    for cluster in clusters:
        centroid_lat = sum(e["lat"] for e in cluster) / len(cluster)
        centroid_lon = sum(e["lon"] for e in cluster) / len(cluster)

        avg_tone = sum(e["tone"] for e in cluster) / len(cluster)
        gdelt_severity = min(1.0, max(0.0, (-avg_tone / 10) * min(1.0, len(cluster) / 50)))

        severity = await compute_anomaly_severity(
            centroid_lat, centroid_lon,
            event_weight=len(cluster) * (1 + abs(avg_tone) / 10)
        )
        severity = max(severity, gdelt_severity)

        if severity > 0.05:
            signal = {
                "id": str(uuid.uuid4()),
                "domain": "news",
                "lat": round(centroid_lat, 4),
                "lon": round(centroid_lon, 4),
                "severity": round(severity, 3),
                "confidence": round(min(0.95, 0.4 + len(cluster) / 20), 2),
                "raw_data": {
                    "cluster_size": len(cluster),
                    "avg_tone": round(avg_tone, 2),
                    "sample_titles": [e["title"][:100] for e in cluster[:3]],
                    "anomaly_type": "news_cluster",
                },
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
            await redis.publish(CHANNEL_NEWS, json.dumps(signal))
            published += 1

    if clusters:
        logger.info(f"News: published {len(clusters)} clusters from {len(geo_events)} articles")
        await publish_system_log("News", "info", f"Processed {len(geo_events)} articles into {len(clusters)} clusters ({published} signals)")

    return published


def cluster_events(events: list) -> list[list]:
    """Simple greedy clustering of events within CLUSTER_RADIUS_KM."""
    used = set()
    clusters = []

    for i, ev in enumerate(events):
        if i in used:
            continue
        cluster = [ev]
        used.add(i)
        for j, other in enumerate(events):
            if j in used:
                continue
            dist = haversine((ev["lat"], ev["lon"]), (other["lat"], other["lon"]))
            if dist <= CLUSTER_RADIUS_KM:
                cluster.append(other)
                used.add(j)
        clusters.append(cluster)

    return clusters
