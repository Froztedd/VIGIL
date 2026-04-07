"""Deterministic actionable insights generation for multi-agent anomaly streams."""

from __future__ import annotations

from datetime import datetime, timedelta
from math import radians, sin, cos, sqrt, atan2
from typing import Any

from app.core.models import AgentRun


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    la1, lo1, la2, lo2 = map(radians, [lat1, lon1, lat2, lon2])
    dlat = la2 - la1
    dlon = lo2 - lo1
    a = sin(dlat / 2) ** 2 + cos(la1) * cos(la2) * sin(dlon / 2) ** 2
    return r * 2 * atan2(sqrt(a), sqrt(1 - a))


def domain_from_agent(agent_name: str) -> str:
    return agent_name.lower().replace("agent", "")


def region_label(lat: float, lon: float) -> str:
    labels = [
        (26.2, 56.3, "Strait of Hormuz"),
        (1.3, 103.8, "Singapore Strait"),
        (25.0, 120.0, "Taiwan Strait"),
        (12.5, 43.2, "Bab el-Mandeb"),
        (35.9, -5.4, "Strait of Gibraltar"),
        (31.0, 32.4, "Suez Corridor"),
    ]
    for rlat, rlon, name in labels:
        if haversine_km(lat, lon, rlat, rlon) <= 400:
            return name
    ns = "N" if lat >= 0 else "S"
    ew = "E" if lon >= 0 else "W"
    return f"Sector {abs(lat):.1f}{ns}/{abs(lon):.1f}{ew}"


def urgency_rank(urgency: str) -> int:
    return {
        "CRITICAL": 4,
        "HIGH": 3,
        "MONITOR": 2,
        "WATCH": 1,
    }.get(urgency, 0)


def recommended_action(domains: set[str], urgency: str) -> str:
    if {"flight", "maritime"}.issubset(domains):
        return "Monitor coordinated air-sea activity and watch for chokepoint disruption indicators."
    if {"finance", "news"}.issubset(domains):
        return "Track sanctions/policy signals and monitor volatility spillover into regional transport lanes."
    if {"maritime", "news", "social"}.issubset(domains):
        return "Assess shipping disruption risk and cross-check narrative amplification for coordinated influence signals."
    if urgency == "CRITICAL":
        return "Review corroboration across independent data streams within 60 minutes."
    if urgency == "HIGH":
        return "Increase monitoring cadence and prepare summary for operations review."
    if urgency == "MONITOR":
        return "Continue surveillance and verify if additional domains corroborate within the next 6 hours."
    return "Maintain watchlist monitoring and re-evaluate on next ingestion cycle."


def build_actionable_insights(runs: list[AgentRun], now: datetime | None = None) -> list[dict[str, Any]]:
    now = now or datetime.utcnow()
    if not runs:
        return []

    clusters: list[dict[str, Any]] = []
    radius_km = 500.0

    for run in runs:
        placed = False
        for cluster in clusters:
            dist = haversine_km(run.lat, run.lon, cluster["lat"], cluster["lon"])
            if dist <= radius_km:
                cluster["runs"].append(run)
                n = len(cluster["runs"])
                cluster["lat"] = sum(r.lat for r in cluster["runs"]) / n
                cluster["lon"] = sum(r.lon for r in cluster["runs"]) / n
                placed = True
                break
        if not placed:
            clusters.append({"lat": run.lat, "lon": run.lon, "runs": [run]})

    insights: list[dict[str, Any]] = []

    for cluster in clusters:
        cruns: list[AgentRun] = cluster["runs"]
        domains = {domain_from_agent(r.agent_name) for r in cruns}
        domain_count = len(domains)
        avg_sev = sum(r.severity_score for r in cruns) / max(len(cruns), 1)

        one_hour_ago = now - timedelta(hours=1)
        six_hour_ago = now - timedelta(hours=6)
        recent_count = sum(1 for r in cruns if r.created_at and r.created_at >= one_hour_ago)
        prev_count = sum(1 for r in cruns if r.created_at and six_hour_ago <= r.created_at < one_hour_ago)
        acceleration = (recent_count + 1) / (prev_count + 1)

        if domain_count >= 3 and acceleration >= 1.8 and avg_sev >= 6.0:
            urgency = "CRITICAL"
            time_sensitivity = "next 1h"
        elif domain_count >= 3 and avg_sev >= 4.5:
            urgency = "HIGH"
            time_sensitivity = "next 6h"
        elif domain_count >= 2:
            urgency = "MONITOR"
            time_sensitivity = "next 6h"
        else:
            urgency = "WATCH"
            time_sensitivity = "next 24h"

        confidence = min(1.0, 0.25 + 0.1 * domain_count + (avg_sev / 10) * 0.35)
        if domain_count < 3:
            confidence = min(confidence, 0.59)

        lat = cluster["lat"]
        lon = cluster["lon"]
        region = region_label(lat, lon)

        summary = (
            f"{len(cruns)} anomalies detected near {region} across {domain_count} domain(s). "
            f"Average severity is {avg_sev:.1f}/10 with a {acceleration:.2f}x recent acceleration trend. "
            f"Current posture: {urgency}."
        )

        insights.append(
            {
                "id": f"ins-{abs(int(lat * 100))}-{abs(int(lon * 100))}-{len(cruns)}",
                "region_name": region,
                "lat": lat,
                "lon": lon,
                "urgency": urgency,
                "trigger_pattern": "multi-domain convergence" if domain_count >= 3 else "anomaly cluster",
                "summary": summary,
                "confidence": round(confidence, 2),
                "contributing_domains": sorted(domains),
                "time_sensitivity": time_sensitivity,
                "recommended_action": recommended_action(domains, urgency),
                "supporting_signals": [r.id for r in cruns],
                "created_at": now.isoformat(),
            }
        )

    insights.sort(
        key=lambda x: (
            urgency_rank(x["urgency"]),
            x["confidence"],
            len(x["supporting_signals"]),
        ),
        reverse=True,
    )
    return insights
