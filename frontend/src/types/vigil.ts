export type Domain = 'flight' | 'news' | 'maritime' | 'finance' | 'social'
export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

export interface Signal {
  id: string
  domain: Domain
  lat: number
  lon: number
  severity: number
  confidence: number
  raw_data: Record<string, unknown>
  created_at: string
}

export interface AgentRun {
  id: string
  signal_id: string
  agent_name: string
  lat: number
  lon: number
  severity_score: number
  confidence: number
  reasoning: string
  llm_enriched?: boolean
  top_analogues: HistoricalAnalogue[]
  created_at: string
}

export interface HistoricalAnalogue {
  id: string
  title: string
  description: string
  lat: number
  lon: number
  date: string
  similarity: number
}

export interface ConvergenceEvent {
  id: string
  lat: number
  lon: number
  consensus_score: number
  severity: Severity
  contributing_domains: string[]
  contributing_signals: ContributingSignal[]
  briefing: string
  created_at: string
}

export interface ContributingSignal {
  agent: string
  lat: number
  lon: number
  reasoning: string
}

export interface SystemLog {
  type: 'system_log'
  timestamp: string
  source: string
  level: 'info' | 'warning' | 'alert' | 'system'
  message: string
}

export interface ActionableInsight {
  id: string
  region_name: string
  lat: number
  lon: number
  urgency: 'WATCH' | 'MONITOR' | 'HIGH' | 'CRITICAL'
  trigger_pattern: string
  summary: string
  confidence: number
  contributing_domains: string[]
  time_sensitivity: string
  recommended_action: string
  supporting_signals: string[]
  created_at: string
}

export interface WorkerHealth {
  worker: string
  status: 'active' | 'throttled' | 'offline' | 'error' | 'market_closed'
  last_poll: string | null
  last_signal_count: number
  last_error?: string | null
  meta?: Record<string, unknown>
}

export type VIGILMessage =
  | { type: 'agent_run'; data: AgentRun }
  | { type: 'convergence'; data: ConvergenceEvent }

export interface RegionIntelligence {
  region: {
    lat: number
    lon: number
    radius_km: number
    sector_name: string
  }
  summary: {
    active_domains: string[]
    total_signals_24h: number
    average_severity: number
    confidence: 'HIGH' | 'MODERATE' | 'LOW'
    confidence_note: string | null
  }
  signals_by_domain: Record<string, {
    id: string
    severity_score: number
    reasoning: string
    created_at: string | null
    raw_data: unknown
    llm_enriched: boolean
  }[]>
  historical_analogues: HistoricalAnalogue[]
  intelligence_report: {
    situation: string
    context: string
    outlook: string
  } | null
  llm_available: boolean
}

export interface RegionCluster {
  id: string
  sector_name: string
  lat: number
  lon: number
  domains: string[]
  signals: AgentRun[]
  avg_severity: number
  total_signals: number
}
