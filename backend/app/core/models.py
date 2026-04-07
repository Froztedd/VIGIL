from datetime import datetime
from sqlalchemy import Column, String, Float, DateTime, Integer, JSON, Boolean, Text
from sqlalchemy.orm import DeclarativeBase
from pgvector.sqlalchemy import Vector


class Base(DeclarativeBase):
    pass


class Signal(Base):
    """Raw signal published by any ingestion worker."""
    __tablename__ = "signals"
    id = Column(String, primary_key=True)
    domain = Column(String, nullable=False)
    lat = Column(Float, nullable=False)
    lon = Column(Float, nullable=False)
    severity = Column(Float, nullable=False)
    confidence = Column(Float, nullable=False)
    raw_data = Column(JSON)
    created_at = Column(DateTime, default=datetime.utcnow)


class AgentRun(Base):
    """Output from a single agent analysis of a signal."""
    __tablename__ = "agent_runs"
    id = Column(String, primary_key=True)
    signal_id = Column(String, nullable=False)
    agent_name = Column(String, nullable=False)
    lat = Column(Float, nullable=False)
    lon = Column(Float, nullable=False)
    severity_score = Column(Float, nullable=False)
    confidence = Column(Float, nullable=False)
    reasoning = Column(Text, nullable=False)
    llm_enriched = Column(Boolean, default=True)
    top_analogues = Column(JSON)
    created_at = Column(DateTime, default=datetime.utcnow)


class ConvergenceEvent(Base):
    """Fired when >=3 agents detect anomalies in the same region within 6 hours."""
    __tablename__ = "convergence_events"
    id = Column(String, primary_key=True)
    lat = Column(Float, nullable=False)
    lon = Column(Float, nullable=False)
    radius_km = Column(Float, default=500.0)
    consensus_score = Column(Float, nullable=False)
    severity = Column(String, nullable=False)
    contributing_agent_runs = Column(JSON)
    contributing_domains = Column(JSON)
    briefing = Column(Text)
    resolved = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class HistoricalCrisisEvent(Base):
    """Seeded from GDELT historical archive. Used for pgvector RAG."""
    __tablename__ = "historical_crisis_events"
    id = Column(String, primary_key=True)
    title = Column(Text, nullable=False)
    description = Column(Text, nullable=False)
    lat = Column(Float, nullable=False)
    lon = Column(Float, nullable=False)
    domain = Column(String, nullable=False)
    severity = Column(Float, nullable=False)
    date = Column(String)
    embedding = Column(Vector(384))


class AgentCredibility(Base):
    """Tracks how reliable each agent has been."""
    __tablename__ = "agent_credibility"
    agent_name = Column(String, primary_key=True)
    credibility_weight = Column(Float, default=1.0)
    total_signals = Column(Integer, default=0)
    confirmed_events = Column(Integer, default=0)
    updated_at = Column(DateTime, default=datetime.utcnow)
