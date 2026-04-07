"""Social/media narrative velocity ingestion worker.

Instead of making its own GDELT API calls (which compete with the news worker for
rate limits), this worker now reuses the news worker's Redis-cached articles and
applies keyword burst detection on top of them.
"""

import asyncio
import json
import uuid
import logging
from datetime import datetime, timezone
from app.core.redis_client import (
    get_redis,
    CHANNEL_SOCIAL,
    publish_system_log,
    write_worker_heartbeat,
)
from app.ingestion.scoring import compute_anomaly_severity

logger = logging.getLogger(__name__)

POLL_INTERVAL = 1800  # 30 minutes — matches news worker cycle
NEWS_CACHE_KEY = "vigil:news_article_cache"  # Same key used by gdelt.py

# Keyword clusters to detect narrative bursts
KEYWORD_CLUSTERS = {
    "military_mobilization": ["military", "mobiliz", "troop", "naval", "exercise", "deploy", "weapon"],
    "civil_unrest": ["protest", "uprising", "unrest", "riot", "demonstrat", "strike", "rally"],
    "conflict_escalation": ["missile", "attack", "bomb", "airstrike", "invasion", "offensive", "shell"],
}

# Country → lat/lon centroid lookup
COUNTRY_COORDS = {
    "United States": (38.9, -77.0), "Russia": (55.8, 37.6), "China": (39.9, 116.4),
    "Iran": (35.7, 51.4), "North Korea": (39.0, 125.8), "South Korea": (37.6, 127.0),
    "Ukraine": (50.4, 30.5), "Israel": (31.8, 35.2), "Palestine": (31.9, 35.2),
    "Saudi Arabia": (24.7, 46.7), "Turkey": (41.0, 29.0), "Syria": (33.5, 36.3),
    "Iraq": (33.3, 44.4), "Yemen": (15.4, 44.2), "India": (28.6, 77.2),
    "Pakistan": (33.7, 73.1), "Afghanistan": (34.5, 69.2), "Taiwan": (25.0, 121.5),
    "Japan": (35.7, 139.7), "Philippines": (14.6, 121.0), "Vietnam": (21.0, 105.8),
    "Myanmar": (19.8, 96.2), "Thailand": (13.8, 100.5), "Egypt": (30.1, 31.2),
    "Libya": (32.9, 13.2), "Sudan": (15.6, 32.5), "Ethiopia": (9.0, 38.7),
    "Somalia": (2.0, 45.3), "Nigeria": (9.1, 7.5), "Congo": (-4.3, 15.3),
    "South Africa": (-33.9, 18.4), "Brazil": (-15.8, -47.9), "Venezuela": (10.5, -66.9),
    "Mexico": (19.4, -99.1), "Colombia": (4.7, -74.1), "Argentina": (-34.6, -58.4),
    "United Kingdom": (51.5, -0.1), "France": (48.9, 2.3), "Germany": (52.5, 13.4),
    "Poland": (52.2, 21.0), "Romania": (44.4, 26.1), "Greece": (38.0, 23.7),
    "Italy": (41.9, 12.5), "Spain": (40.4, -3.7), "Norway": (59.9, 10.7),
    "Sweden": (59.3, 18.1), "Finland": (60.2, 24.9), "Estonia": (59.4, 24.7),
    "Latvia": (56.9, 24.1), "Lithuania": (54.7, 25.3), "Belarus": (53.9, 27.6),
    "Georgia": (41.7, 44.8), "Armenia": (40.2, 44.5), "Azerbaijan": (40.4, 49.9),
    "Kazakhstan": (51.2, 71.4), "Indonesia": (-6.2, 106.8), "Malaysia": (3.1, 101.7),
    "Singapore": (1.3, 103.8), "Australia": (-33.9, 151.2),
}

# Reverse lookup: keyword in title → likely country
_TITLE_COUNTRY_MAP: list[tuple[list[str], str]] = [
    (["ukraine", "kyiv", "zelensk"], "Ukraine"),
    (["russia", "moscow", "kremlin", "putin"], "Russia"),
    (["china", "beijing", "taiwan"], "China"),
    (["iran", "tehran"], "Iran"),
    (["israel", "gaza", "hamas"], "Israel"),
    (["iraq", "baghdad"], "Iraq"),
    (["syria", "damascus"], "Syria"),
    (["yemen", "houthi"], "Yemen"),
    (["north korea", "pyongyang"], "North Korea"),
    (["india", "delhi", "mumbai"], "India"),
    (["japan", "tokyo"], "Japan"),
    (["egypt", "cairo"], "Egypt"),
    (["saudi", "riyadh"], "Saudi Arabia"),
    (["turkey", "ankara", "istanbul"], "Turkey"),
    (["pakistan", "islamabad"], "Pakistan"),
    (["nigeria", "lagos"], "Nigeria"),
    (["brazil", "brasilia"], "Brazil"),
    (["mexico", "mexico city"], "Mexico"),
    (["philippines", "manila"], "Philippines"),
    (["myanmar", "yangon"], "Myanmar"),
    (["sudan", "khartoum"], "Sudan"),
    (["ethiopia", "addis"], "Ethiopia"),
    (["somalia", "mogadishu"], "Somalia"),
    (["venezuela", "caracas"], "Venezuela"),
    (["colombia", "bogota"], "Colombia"),
]


async def run_forever():
    """Main loop: analyze cached news articles for keyword narrative bursts."""
    logger.info("Social ingestion worker starting")
    await asyncio.sleep(60)  # Wait for news worker to populate cache first
    await publish_system_log("Social", "system", "Social narrative ingestion worker starting")
    redis = await get_redis()

    while True:
        try:
            published = await analyze_cached_articles(redis)
            await write_worker_heartbeat(
                worker="social",
                status="active",
                last_signal_count=published,
                meta={"source": "news_cache"},
            )
        except Exception as e:
            logger.error(f"Social analysis error: {e}")
            await write_worker_heartbeat(
                worker="social",
                status="error",
                last_signal_count=0,
                last_error=str(e)[:200],
            )

        await asyncio.sleep(POLL_INTERVAL)


async def analyze_cached_articles(redis) -> int:
    """Read news worker's cached articles and detect keyword narrative bursts."""
    raw = await redis.get(NEWS_CACHE_KEY)
    if not raw:
        logger.debug("Social: No cached news articles available yet")
        return 0

    try:
        articles = json.loads(raw)
    except Exception:
        return 0

    if not articles:
        return 0

    published = 0

    for cluster_name, keywords in KEYWORD_CLUSTERS.items():
        # Filter articles matching this keyword cluster
        matching = []
        for art in articles:
            title = (art.get("title", "") or "").lower()
            if any(kw in title for kw in keywords):
                matching.append(art)

        if not matching:
            continue

        # Geocode matching articles to countries
        country_counts: dict[str, int] = {}
        for art in matching:
            title = (art.get("title", "") or "").lower()
            country = _geocode_to_country(title, art.get("sourcecountry", ""))
            if country:
                country_counts[country] = country_counts.get(country, 0) + 1

        # Welford burst detection on total cluster count
        current_count = len(matching)
        stats_key = f"vigil:social_stats:{cluster_name}"
        raw_stats = await redis.get(stats_key)

        if raw_stats:
            stats = json.loads(raw_stats)
            n = stats.get("n", 1)
            mean = stats.get("mean", current_count)
            m2 = stats.get("m2", 0)

            n += 1
            delta = current_count - mean
            mean += delta / n
            delta2 = current_count - mean
            m2 += delta * delta2
            std = (m2 / max(n - 1, 1)) ** 0.5
            burst = (current_count - mean) / (std + 1)
            stats = {"n": n, "mean": mean, "m2": m2}
        else:
            burst = 0.0
            stats = {"n": 1, "mean": current_count, "m2": 0}

        await redis.setex(stats_key, 7 * 86400, json.dumps(stats))

        if burst <= 1.5:
            continue

        # Publish burst signals
        for country, count in country_counts.items():
            if count < 2:
                continue

            coords = COUNTRY_COORDS.get(country)
            if not coords:
                continue

            lat, lon = coords
            severity = await compute_anomaly_severity(lat, lon, event_weight=burst)
            severity = max(severity, min(1.0, (burst - 1.5) / 3.0))

            if severity > 0.05:
                signal = {
                    "id": str(uuid.uuid4()),
                    "domain": "social",
                    "lat": lat,
                    "lon": lon,
                    "severity": round(severity, 3),
                    "confidence": round(min(0.9, 0.4 + burst / 5), 2),
                    "raw_data": {
                        "keyword_cluster": cluster_name,
                        "article_count": current_count,
                        "country": country,
                        "burst_score": round(burst, 2),
                        "location_article_count": count,
                        "anomaly_type": "keyword_burst",
                    },
                    "created_at": datetime.now(timezone.utc).isoformat(),
                }
                await redis.publish(CHANNEL_SOCIAL, json.dumps(signal))
                logger.info(f"Social burst: '{cluster_name}' in {country}, burst={burst:.2f}")
                await publish_system_log("Social", "warning", f"Narrative burst: '{cluster_name}' in {country}, burst={burst:.2f}")
                published += 1

    if published:
        await publish_system_log("Social", "info", f"Detected {published} narrative burst signals from {len(articles)} cached articles")

    return published


def _geocode_to_country(title: str, source_country: str) -> str | None:
    """Best-effort geocoding: check source_country first, then title keywords."""
    if source_country and source_country in COUNTRY_COORDS:
        return source_country
    for keywords, country in _TITLE_COUNTRY_MAP:
        if any(kw in title for kw in keywords):
            return country
    return None
