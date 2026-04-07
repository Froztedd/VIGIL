# VIGIL v2 — Project Status & Roadmap

## What Is Currently Built

### Frontend (React 18 + TypeScript + Vite + CesiumJS)

**Shell (always visible):**
- **TopBar** — VIGIL logo, 4 view tabs (GLOBAL / REGIONAL / ANOMALY / ARCHIVE), search bar (opens AI Query Panel), notification/settings/profile icons
- **Sidebar** — Sentinel avatar, 5 nav items (Intelligence / Network / Logs / Terminal / Vault), DEPLOY AGENT button
- **StatusBar** — Version, encryption status, UTC clock, latency
- **MetricsRow** — Active agents, signals processed, convergences, latency

**Views:**
| View | Status | What Works | What Doesn't |
|------|--------|------------|--------------|
| **Global** (Globe + Feed) | **Fully functional** | CesiumJS 3D globe, real-time signal pulses, convergence shockwaves, signal feed with domain filter pills, convergence panel, 4 globe visual modes (Standard/Night Ops/Thermal/Signal Only), region inspector on click | Globe is preserved across tab switches now (no longer destroyed) |
| **Regional** | **UI built, no real map** | 3-column layout renders, shows nearby signals from memory, coordinate chips, sector naming, signal velocity chart, intel report with mock data | Center area is a placeholder — no actual zoomed CesiumJS map. Intel report data is generated client-side, not from backend `/api/intelligence/report` |
| **Archive** | **UI built, filters work locally** | Domain toggles, severity checkboxes, convergence log table, timeline replay with play/pause | Only filters data already in memory (from initial REST fetch + WebSocket). No backend search endpoint (`/api/convergence/search`) exists yet. No date range filtering |
| **Anomaly** | **Placeholder only** | Shows "coming soon" message | Not designed or specified in detail |
| **Terminal** | **UI built, demo data** | 3-column layout, 5 agent cards with CPU/MEM bars, color-coded log stream, command input, credibility panel with trust slider | Agent stats are hardcoded. Log stream is demo data, not connected to real `vigil:system_logs` channel. Command input has no backend endpoint. CPU/MEM bars don't reflect real values |
| **AI Query Panel** | **UI built, demo fallback** | Opens with `/` key or search bar click, chat interface, sends to `POST /api/query` | Backend endpoint doesn't exist. Falls back to hardcoded demo responses |

**Sidebar navigation:**
| Sidebar Item | Status |
|-------------|--------|
| **Intelligence** | Works — shows tab-driven views (Global/Regional/Anomaly/Archive) |
| **Terminal** | Works — shows TerminalView |
| **Network** | Placeholder ("Coming soon") |
| **Logs** | Placeholder ("Coming soon") |
| **Vault** | Placeholder ("Coming soon") |

**DEPLOY AGENT button:** Currently does nothing. It's a styled UI element with no functionality.

### Backend (FastAPI + Python 3.11 + PostgreSQL + Redis + LangGraph)

**What's running:**
- 5 LangGraph agents (FlightAgent, NewsAgent, MaritimeAgent, FinanceAgent, SocialAgent)
- 5 ingestion workers (OpenSky, GDELT, AISStream, Finance via yfinance, Social via Reddit/PRAW)
- Convergence engine (detects ≥3 agent correlation within 500km / 6 hours)
- Redis pub/sub bridge → WebSocket → browser
- PostgreSQL with pgvector for RAG historical analysis

**Existing API endpoints:**
| Endpoint | Status |
|----------|--------|
| `GET /api/signals/recent?limit=50` | Working |
| `GET /api/convergence/recent?limit=20` | Working |
| `GET /api/convergence/{event_id}` | Working |
| `GET /api/agents/status` | Working |
| `GET /api/health` | Working |

**WebSocket channels bridged to frontend:**
- `vigil:agent_runs` — real-time agent analysis results
- `vigil:convergence` — convergence events

### Why You Only See One Agent

The number of agents you see depends on which data sources are actively producing signals:

- **FlightAgent** — depends on OpenSky Network (polls every 15 min). Usually works reliably.
- **NewsAgent** — depends on GDELT (polls every 30 min). May take time to produce results.
- **MaritimeAgent** — depends on AISStream WebSocket. Requires `AISSTREAM_API_KEY` to be valid.
- **FinanceAgent** — depends on yfinance (polls every 5 min). Gated by `ENABLE_FINANCE_AGENT=true`.
- **SocialAgent** — depends on Reddit/PRAW (polls every 30 min). Gated by `ENABLE_SOCIAL_AGENT=true`. May need Reddit API credentials.

Check Docker logs (`docker compose logs -f`) to see which ingestion loops are running and if any are erroring.

---

## What Needs To Be Done

### Priority 1: Backend API Additions (Required for frontend to be fully functional)

These 8 endpoints are specified in the design but **not yet implemented**:

| Endpoint | Purpose | Needed By |
|----------|---------|-----------|
| `GET /api/signals/nearby?lat=X&lon=X&radius_km=500&limit=5` | Haversine-filtered signals near a point | Globe Region Inspector |
| `GET /api/signals/region?lat=X&lon=X&radius_km=500&hours=6` | Time-bucketed signal data for a region | Regional View velocity chart |
| `GET /api/metrics` | Live counts: agents online, signals 24h, convergences, latency | MetricsRow (currently uses client-side calculation) |
| `GET /api/intelligence/report?lat=X&lon=X` | LLM-generated regional intel report | Regional View intel panel |
| `GET /api/convergence/search?domains=X&min_severity=X&start=X&end=X` | Filtered convergence search | Archive View |
| `GET /api/convergence/{id}/timeline` | Contributing signals in chronological order | Archive View timeline replay |
| `POST /api/query` | AI query with context from recent data | AI Query Panel |
| `POST /api/terminal/command` | Terminal command execution (status, inject, query) | Terminal View command input |

### Priority 2: Backend WebSocket Addition

- Add `vigil:system_logs` Redis channel
- Each ingestion worker and agent should publish structured log messages to this channel
- Bridge it through `redis_to_ws_bridge()` in `app/api/ws.py`
- Connect Terminal View's LiveLogStream to consume these messages

### Priority 3: Frontend — Wire Real Data

Once backend endpoints exist:

1. **Region Inspector** — call `/api/signals/nearby` instead of filtering client-side
2. **Regional View** — call `/api/signals/region` for velocity chart data, `/api/intelligence/report` for intel panel
3. **Archive View** — call `/api/convergence/search` with filter parameters instead of filtering in-memory
4. **Timeline Replay** — call `/api/convergence/{id}/timeline` for chronological signal data
5. **Terminal View** — connect to `vigil:system_logs` WebSocket channel, wire command input to `/api/terminal/command`
6. **AI Query Panel** — already tries `/api/query`, just needs the backend endpoint to exist
7. **MetricsRow** — optionally call `/api/metrics` instead of computing client-side

### Priority 4: Frontend — Remaining Features

- **Regional View center map** — embed a second CesiumJS Viewer zoomed to the region (or reuse the globe with a camera fly-to)
- **Network sidebar module** — no design spec exists yet
- **Logs sidebar module** — could reuse Terminal's LiveLogStream in a different layout
- **Vault sidebar module** — no design spec exists yet
- **DEPLOY AGENT button** — needs a backend endpoint to dynamically launch agents
- **Anomaly View** — needs design specification and implementation

### Priority 5: Polish & Production

- WebSocket reconnection with exponential backoff (currently fixed 3s)
- Signal feed windowing (only render visible items)
- Error boundaries around CesiumJS
- Loading states while waiting for initial data
- Production WebSocket URL configuration
- Docker multi-stage build for frontend

---

## File Structure

```
frontend/src/
├── App.tsx                              # Shell + view routing
├── main.tsx                             # Entry point
├── styles/
│   ├── tokens.ts                        # Design tokens
│   └── global.css                       # Base styles + animations
├── components/
│   ├── Globe.tsx                        # CesiumJS globe (with modes + inspector)
│   ├── SignalFeed.tsx                   # Signal feed (with domain filter pills)
│   ├── ConvergencePanel.tsx             # Convergence detail overlay
│   ├── MetricsBar.tsx                   # [OLD — not imported]
│   ├── AgentStatusBar.tsx               # [OLD — not imported]
│   ├── shell/
│   │   ├── TopBar.tsx
│   │   ├── Sidebar.tsx
│   │   ├── StatusBar.tsx
│   │   └── MetricsRow.tsx
│   ├── globe/
│   │   ├── GlobeControls.tsx            # 4 visual modes
│   │   └── RegionInspector.tsx          # Click-to-inspect
│   ├── regional/
│   │   ├── RegionalLogs.tsx
│   │   ├── IntelReport.tsx
│   │   └── SignalVelocityChart.tsx
│   ├── archive/
│   │   ├── ArchiveFilters.tsx
│   │   ├── ConvergenceLog.tsx
│   │   └── TimelineReplay.tsx
│   ├── terminal/
│   │   ├── AgentStatusPanel.tsx
│   │   ├── LiveLogStream.tsx
│   │   └── CredibilityPanel.tsx
│   └── query/
│       └── QueryPanel.tsx
├── views/
│   ├── GlobalView.tsx                   # Globe + feed + convergence
│   ├── RegionalView.tsx                 # 3-col drill-down
│   ├── AnomalyView.tsx                  # Placeholder
│   ├── ArchiveView.tsx                  # 3-col archive
│   └── TerminalView.tsx                 # 3-col terminal
├── hooks/
│   ├── useVIGILSocket.ts               # WebSocket connection
│   └── useGlobeSignals.ts              # [not actively used]
├── utils/
│   └── sectors.ts                       # Geographic sector naming
└── types/
    └── vigil.ts                         # TypeScript interfaces
```

---

## Quick Reference: How To Run

```bash
# Terminal 1 — Backend
cd vigil
docker compose up

# Terminal 2 — Frontend
cd vigil/frontend
npm run dev

# Open http://localhost:5173
```

Check `docker compose logs -f` to verify all 5 agents and ingestion loops are running.
