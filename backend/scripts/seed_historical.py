"""Seed historical crisis events for pgvector RAG."""

import asyncio
import uuid
import json
import logging
import httpx
from sentence_transformers import SentenceTransformer
from app.core.database import AsyncSessionLocal, init_db
from app.core.models import HistoricalCrisisEvent, AgentCredibility

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

GDELT_DOC_URL = "https://api.gdeltproject.org/api/v2/doc/doc"

SEED_QUERIES = [
    "Strait of Hormuz tanker attack",
    "South China Sea military exercise",
    "Eastern Europe military mobilization",
    "Taiwan Strait tensions",
    "Red Sea shipping attack",
    "Persian Gulf naval incident",
    "Black Sea naval conflict",
    "North Korea missile launch",
    "Suez Canal blockage",
    "Somali piracy Indian Ocean",
]

# Hardcoded well-known historical crisis events
HARDCODED_EVENTS = [
    {"title": "Gulf War - Operation Desert Storm", "description": "Coalition forces launch military operation to liberate Kuwait from Iraqi invasion. Massive air campaign followed by ground offensive.", "lat": 29.3, "lon": 47.5, "domain": "flight", "severity": 0.95, "date": "1991-01-17"},
    {"title": "Suez Crisis 1956", "description": "Military conflict over control of the Suez Canal involving Egypt, Israel, France, and the United Kingdom.", "lat": 30.5, "lon": 32.3, "domain": "maritime", "severity": 0.9, "date": "1956-10-29"},
    {"title": "Malacca Strait Piracy Surge 2004", "description": "Significant increase in piracy incidents in the Strait of Malacca threatening global shipping lanes.", "lat": 2.5, "lon": 101.5, "domain": "maritime", "severity": 0.7, "date": "2004-03-01"},
    {"title": "MH370 Disappearance Zone", "description": "Malaysia Airlines Flight 370 disappeared over the South China Sea/Indian Ocean, one of aviation's greatest mysteries.", "lat": 7.0, "lon": 103.5, "domain": "flight", "severity": 0.85, "date": "2014-03-08"},
    {"title": "Iranian Seizure of British Tanker Stena Impero", "description": "Iran's IRGC seized the British-flagged oil tanker in the Strait of Hormuz, escalating tensions.", "lat": 26.5, "lon": 56.2, "domain": "maritime", "severity": 0.8, "date": "2019-07-19"},
    {"title": "Ever Given Suez Canal Blockage", "description": "Container ship Ever Given ran aground blocking the Suez Canal for six days disrupting global trade.", "lat": 30.0, "lon": 32.6, "domain": "maritime", "severity": 0.75, "date": "2021-03-23"},
    {"title": "2022 Taiwan Strait Crisis", "description": "Chinese military exercises around Taiwan following US congressional visit, involving missile launches and naval maneuvers.", "lat": 24.5, "lon": 119.0, "domain": "news", "severity": 0.9, "date": "2022-08-04"},
    {"title": "Houthi Red Sea Shipping Attacks 2024", "description": "Yemen-based Houthi forces launch sustained attacks on commercial shipping in the Red Sea and Gulf of Aden.", "lat": 13.5, "lon": 43.0, "domain": "maritime", "severity": 0.85, "date": "2024-01-11"},
    {"title": "Russia-Ukraine Black Sea Naval Confrontation", "description": "Russian naval forces seize Ukrainian vessels near the Kerch Strait, blocking access to the Sea of Azov.", "lat": 45.3, "lon": 36.5, "domain": "maritime", "severity": 0.8, "date": "2018-11-25"},
    {"title": "North Korea ICBM Launch 2017", "description": "North Korea tests Hwasong-15 ICBM capable of reaching continental United States, escalating nuclear tensions.", "lat": 39.0, "lon": 125.7, "domain": "news", "severity": 0.95, "date": "2017-11-29"},
    {"title": "USS Cole Attack Aden", "description": "Al-Qaeda suicide bombers attack USS Cole in Aden harbor, killing 17 sailors.", "lat": 12.8, "lon": 45.0, "domain": "maritime", "severity": 0.9, "date": "2000-10-12"},
    {"title": "Crimea Annexation 2014", "description": "Russia annexes Crimean Peninsula from Ukraine following military occupation and disputed referendum.", "lat": 44.9, "lon": 34.1, "domain": "news", "severity": 0.95, "date": "2014-03-18"},
    {"title": "Arab Spring Egypt Protests", "description": "Mass protests in Cairo's Tahrir Square lead to the overthrow of President Mubarak after 30 years in power.", "lat": 30.0, "lon": 31.2, "domain": "social", "severity": 0.9, "date": "2011-01-25"},
    {"title": "2019 Persian Gulf Oil Tanker Attacks", "description": "Multiple oil tankers attacked in the Gulf of Oman near the Strait of Hormuz, raising tensions between US and Iran.", "lat": 25.4, "lon": 57.1, "domain": "maritime", "severity": 0.8, "date": "2019-06-13"},
    {"title": "2020 Oil Price War", "description": "Saudi Arabia-Russia oil price war crashes global oil prices to negative territory for the first time in history.", "lat": 24.7, "lon": 46.7, "domain": "finance", "severity": 0.85, "date": "2020-03-09"},
    {"title": "South China Sea Island Militarization", "description": "China deploys anti-ship missiles and surface-to-air missiles on artificial islands in the disputed South China Sea.", "lat": 11.0, "lon": 114.0, "domain": "news", "severity": 0.75, "date": "2018-05-02"},
    {"title": "Indian-Pakistani Standoff Kashmir 2019", "description": "India conducts airstrikes in Pakistan following Pulwama attack, leading to aerial combat and captured pilot.", "lat": 34.1, "lon": 74.8, "domain": "flight", "severity": 0.85, "date": "2019-02-26"},
    {"title": "Ethiopian Civil War Tigray", "description": "Ethiopian government forces launch military offensive in Tigray region sparking humanitarian crisis.", "lat": 13.5, "lon": 39.5, "domain": "news", "severity": 0.8, "date": "2020-11-04"},
    {"title": "Libya Civil War Tripoli Offensive", "description": "Forces loyal to Khalifa Haftar launch offensive to capture Tripoli, escalating Libya's civil conflict.", "lat": 32.9, "lon": 13.2, "domain": "news", "severity": 0.75, "date": "2019-04-04"},
    {"title": "Myanmar Military Coup 2021", "description": "Myanmar military seizes power detaining Aung San Suu Kyi, sparking nationwide protests and civil disobedience.", "lat": 19.8, "lon": 96.2, "domain": "social", "severity": 0.85, "date": "2021-02-01"},
]


async def seed_from_gdelt(embedder: SentenceTransformer):
    """Fetch and seed events from GDELT API."""
    async with httpx.AsyncClient(timeout=30.0) as client:
        for query in SEED_QUERIES:
            try:
                params = {
                    "query": query,
                    "mode": "artlist",
                    "maxrecords": "20",
                    "format": "json",
                }
                resp = await client.get(GDELT_DOC_URL, params=params)
                if resp.status_code != 200:
                    logger.warning(f"GDELT returned {resp.status_code} for '{query}'")
                    continue

                data = resp.json()
                articles = data.get("articles", []) or []

                async with AsyncSessionLocal() as session:
                    for article in articles[:10]:
                        title = article.get("title", "")
                        url = article.get("url", "")
                        lat = article.get("sourcelat")
                        lon = article.get("sourcelon")

                        if not title or lat is None or lon is None:
                            continue
                        try:
                            lat = float(lat)
                            lon = float(lon)
                        except (ValueError, TypeError):
                            continue
                        if abs(lat) < 0.01 and abs(lon) < 0.01:
                            continue

                        # Determine domain from query
                        domain = "news"
                        if "tanker" in query or "shipping" in query or "piracy" in query or "naval" in query:
                            domain = "maritime"
                        elif "missile" in query:
                            domain = "flight"

                        embedding = embedder.encode(f"{title} {domain}").tolist()

                        event = HistoricalCrisisEvent(
                            id=str(uuid.uuid4()),
                            title=title[:500],
                            description=f"Source: {url[:200]}",
                            lat=lat,
                            lon=lon,
                            domain=domain,
                            severity=0.6,
                            date=article.get("seendate", ""),
                            embedding=embedding,
                        )
                        session.add(event)
                    await session.commit()

                logger.info(f"Seeded GDELT results for: {query}")
            except Exception as e:
                logger.error(f"Error seeding '{query}': {e}")


async def seed_hardcoded(embedder: SentenceTransformer):
    """Seed hardcoded historical crisis events."""
    async with AsyncSessionLocal() as session:
        for ev in HARDCODED_EVENTS:
            embedding = embedder.encode(f"{ev['title']} {ev['domain']}").tolist()
            event = HistoricalCrisisEvent(
                id=str(uuid.uuid4()),
                title=ev["title"],
                description=ev["description"],
                lat=ev["lat"],
                lon=ev["lon"],
                domain=ev["domain"],
                severity=ev["severity"],
                date=ev["date"],
                embedding=embedding,
            )
            session.add(event)
        await session.commit()
    logger.info(f"Seeded {len(HARDCODED_EVENTS)} hardcoded historical events")


async def seed_agent_credibility():
    """Initialize default credibility for all agents."""
    agents = ["FlightAgent", "NewsAgent", "MaritimeAgent", "FinanceAgent", "SocialAgent"]
    async with AsyncSessionLocal() as session:
        for name in agents:
            cred = AgentCredibility(
                agent_name=name,
                credibility_weight=1.0,
                total_signals=0,
                confirmed_events=0,
            )
            session.add(cred)
        await session.commit()
    logger.info("Seeded agent credibility defaults")


async def main():
    logger.info("Initializing database...")
    await init_db()

    logger.info("Loading embedding model...")
    embedder = SentenceTransformer("all-MiniLM-L6-v2")

    logger.info("Seeding hardcoded historical events...")
    await seed_hardcoded(embedder)

    logger.info("Seeding from GDELT API...")
    await seed_from_gdelt(embedder)

    logger.info("Seeding agent credibility...")
    await seed_agent_credibility()

    logger.info("Seeding complete!")


if __name__ == "__main__":
    asyncio.run(main())
