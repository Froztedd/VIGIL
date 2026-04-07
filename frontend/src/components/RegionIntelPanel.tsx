import React, { useEffect, useState } from 'react'
import { colors, fonts } from '../styles/tokens'
import { RegionIntelligence, AgentRun } from '../types/vigil'
import { getSectorName, formatCoords } from '../utils/sectors'

const API_BASE = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:8000'

const DOMAIN_ICONS: Record<string, string> = {
  flight: '✈',
  news: '◆',
  maritime: '⚓',
  finance: '$',
  social: '◉',
}

const ALL_DOMAINS = ['flight', 'news', 'maritime', 'finance', 'social']

interface RegionIntelPanelProps {
  lat: number
  lon: number
  onClose: () => void
  /** Optionally pass client-side signals for instant rendering */
  nearbySignals?: AgentRun[]
}

const RegionIntelPanel: React.FC<RegionIntelPanelProps> = ({ lat, lon, onClose, nearbySignals }) => {
  const [data, setData] = useState<RegionIntelligence | null>(null)
  const [loading, setLoading] = useState(true)
  const [llmLoading, setLlmLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    const fetchIntel = async () => {
      setLoading(true)
      setLlmLoading(true)
      try {
        const res = await fetch(`${API_BASE}/api/intelligence/region?lat=${lat}&lon=${lon}&radius_km=500`)
        if (res.ok && !cancelled) {
          const intel: RegionIntelligence = await res.json()
          setData(intel)
          setLlmLoading(!intel.llm_available)
        }
      } catch {
        // Build deterministic-only data from client-side signals
        if (nearbySignals && nearbySignals.length > 0 && !cancelled) {
          const byDomain: RegionIntelligence['signals_by_domain'] = {}
          for (const s of nearbySignals) {
            const domain = s.agent_name.replace('Agent', '').toLowerCase()
            if (!byDomain[domain]) byDomain[domain] = []
            byDomain[domain].push({
              id: s.id,
              severity_score: s.severity_score,
              reasoning: s.reasoning,
              created_at: s.created_at,
              raw_data: s.top_analogues,
              llm_enriched: s.llm_enriched || false,
            })
          }
          const activeDomains = Object.keys(byDomain)
          const avgSev = nearbySignals.reduce((a, s) => a + s.severity_score, 0) / nearbySignals.length
          setData({
            region: { lat, lon, radius_km: 500, sector_name: getSectorName(lat, lon) },
            summary: {
              active_domains: activeDomains,
              total_signals_24h: nearbySignals.length,
              average_severity: Math.round(avgSev * 10) / 10,
              confidence: activeDomains.length >= 4 ? 'HIGH' : activeDomains.length >= 2 ? 'MODERATE' : 'LOW',
              confidence_note: activeDomains.length < 3
                ? `Limited data: ${ALL_DOMAINS.filter(d => !activeDomains.includes(d)).join(', ')} streams not reporting.`
                : null,
            },
            signals_by_domain: byDomain,
            historical_analogues: [],
            intelligence_report: null,
            llm_available: false,
          })
        }
      }
      if (!cancelled) setLoading(false)
    }

    fetchIntel()
    return () => { cancelled = true }
  }, [lat, lon, nearbySignals])

  const sectorName = data?.region?.sector_name || getSectorName(lat, lon)
  const coordStr = formatCoords(lat, lon)
  const confidence = data?.summary?.confidence || 'LOW'
  const confidenceColor = confidence === 'HIGH' ? colors.secondary
    : confidence === 'MODERATE' ? colors.social
    : colors.outline
  const activeDomains = data?.summary?.active_domains || []

  return (
    <div style={styles.panel}>
      {/* Close button */}
      <button style={styles.closeBtn} onClick={onClose}>
        <span className="material-symbols-outlined" style={{ fontSize: 18, color: colors.onSurfaceVariant }}>close</span>
      </button>

      {/* Header */}
      <div style={styles.header}>
        <div style={styles.sectorName}>{sectorName}</div>
        <div style={styles.coords}>{coordStr}</div>
      </div>

      {/* Domain contribution pills */}
      <div style={styles.domainPills}>
        {ALL_DOMAINS.map(d => {
          const active = activeDomains.includes(d)
          return (
            <span
              key={d}
              style={{
                ...styles.pill,
                background: active ? `${(colors.domain as Record<string, string>)[d]}26` : `${colors.outline}11`,
                color: active ? (colors.domain as Record<string, string>)[d] : `${colors.outline}66`,
              }}
            >
              {DOMAIN_ICONS[d]} {d.toUpperCase()}
            </span>
          )
        })}
      </div>

      {/* Confidence bar */}
      <div style={styles.sectionLabel}>CONFIDENCE</div>
      <div style={styles.confidenceBar}>
        {ALL_DOMAINS.map(d => {
          const active = activeDomains.includes(d)
          return (
            <div
              key={d}
              style={{
                flex: 1,
                height: 4,
                background: active
                  ? (colors.domain as Record<string, string>)[d]
                  : `${colors.outline}33`,
              }}
            />
          )
        })}
      </div>
      <div style={{ ...styles.confidenceLabel, color: confidenceColor }}>
        {confidence}
        {data?.summary?.confidence_note && (
          <span style={styles.confidenceNote}> — {data.summary.confidence_note}</span>
        )}
      </div>

      {/* Summary stats */}
      {data && (
        <div style={styles.statsRow}>
          <div style={styles.stat}>
            <div style={styles.statValue}>{data.summary.total_signals_24h}</div>
            <div style={styles.statLabel}>SIGNALS 24H</div>
          </div>
          <div style={styles.stat}>
            <div style={styles.statValue}>{data.summary.average_severity.toFixed(1)}</div>
            <div style={styles.statLabel}>AVG SEVERITY</div>
          </div>
          <div style={styles.stat}>
            <div style={styles.statValue}>{activeDomains.length}/5</div>
            <div style={styles.statLabel}>STREAMS</div>
          </div>
        </div>
      )}

      <div style={styles.divider} />

      {/* Per-domain signal cards */}
      <div style={styles.scrollArea}>
        {loading && (
          <div style={styles.loadingState}>
            <span className="material-symbols-outlined" style={{ fontSize: 20, color: colors.primary, animation: 'spin 2s linear infinite' }}>sync</span>
            <span style={styles.loadingText}>Loading intelligence data...</span>
          </div>
        )}

        {data && Object.entries(data.signals_by_domain).map(([domain, signals]) => (
          <div key={domain} style={styles.domainSection}>
            <div style={{
              ...styles.domainHeader,
              color: (colors.domain as Record<string, string>)[domain] || colors.primary,
            }}>
              {DOMAIN_ICONS[domain]} {domain.toUpperCase()} — {signals.length} signal{signals.length !== 1 ? 's' : ''}
            </div>
            {signals.slice(0, 3).map((s, i) => (
              <div key={i} style={styles.signalCard}>
                <div style={styles.signalHeader}>
                  <span style={styles.signalSeverity}>
                    {s.severity_score.toFixed(1)}
                  </span>
                  <span style={{
                    ...styles.enrichBadge,
                    color: s.llm_enriched ? colors.secondary : colors.outline,
                    background: s.llm_enriched ? `${colors.secondary}22` : `${colors.outline}22`,
                  }}>
                    {s.llm_enriched ? 'AI' : 'AUTO'}
                  </span>
                  {s.created_at && (
                    <span style={styles.signalTime}>
                      {new Date(s.created_at).toLocaleTimeString()}
                    </span>
                  )}
                </div>
                <div style={styles.signalReasoning}>{s.reasoning}</div>
              </div>
            ))}
          </div>
        ))}

        {/* Historical analogues */}
        {data && data.historical_analogues.length > 0 && (
          <div style={styles.domainSection}>
            <div style={{ ...styles.sectionLabel, marginTop: 4 }}>HISTORICAL ANALOGUES</div>
            {data.historical_analogues.map((a, i) => (
              <div key={i} style={styles.analogueCard}>
                <div style={styles.analogueTitle}>{a.title}</div>
                <div style={styles.analogueDesc}>{a.description?.slice(0, 120)}</div>
                <div style={styles.analogueMeta}>
                  <div style={styles.matchBar}>
                    <div style={{
                      ...styles.matchFill,
                      width: `${Math.round(a.similarity * 100)}%`,
                    }} />
                  </div>
                  <span style={styles.matchPct}>{Math.round(a.similarity * 100)}%</span>
                  <span style={styles.analogueDate}>{a.date}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div style={styles.divider} />

        {/* Intelligence report */}
        {data?.intelligence_report ? (
          <div style={styles.reportSection}>
            <div style={styles.reportHeader}>SITUATION</div>
            <div style={styles.reportText}>{data.intelligence_report.situation}</div>
            <div style={styles.reportHeader}>CONTEXT</div>
            <div style={styles.reportText}>{data.intelligence_report.context}</div>
            <div style={styles.reportHeader}>OUTLOOK</div>
            <div style={styles.reportText}>{data.intelligence_report.outlook}</div>
          </div>
        ) : llmLoading && !loading ? (
          <div style={styles.llmLoading}>
            <span className="material-symbols-outlined" style={{ fontSize: 16, color: colors.primary, animation: 'spin 2s linear infinite' }}>psychology</span>
            <span style={styles.loadingText}>LOADING ANALYSIS...</span>
          </div>
        ) : data && !data.llm_available ? (
          <div style={styles.llmUnavailable}>
            AI analysis unavailable. The data above reflects automated detection from {activeDomains.length} active intelligence stream{activeDomains.length !== 1 ? 's' : ''}.
          </div>
        ) : null}
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  panel: {
    width: 400,
    minWidth: 400,
    height: '100%',
    background: colors.surfaceContainerLow,
    display: 'flex',
    flexDirection: 'column',
    position: 'relative',
    boxShadow: `-8px 0 24px rgba(0, 0, 0, 0.4)`,
    zIndex: 20,
  },
  closeBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    padding: 4,
    zIndex: 1,
  },
  header: {
    padding: '20px 20px 8px',
  },
  sectorName: {
    fontFamily: fonts.headline,
    fontSize: '1.25rem',
    fontWeight: 700,
    color: colors.onSurface,
    letterSpacing: '-0.02em',
    paddingRight: 32,
  },
  coords: {
    fontFamily: fonts.mono,
    fontSize: '11px',
    color: colors.outline,
    marginTop: 4,
  },
  domainPills: {
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: 4,
    padding: '8px 20px',
  },
  pill: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    fontWeight: 600,
    letterSpacing: '0.1em',
    padding: '3px 8px',
    textTransform: 'uppercase' as const,
  },
  sectionLabel: {
    fontFamily: fonts.headline,
    fontSize: '10px',
    fontWeight: 600,
    letterSpacing: '0.2em',
    color: colors.primary,
    textTransform: 'uppercase' as const,
    padding: '0 20px',
    marginTop: 12,
    marginBottom: 6,
  },
  confidenceBar: {
    display: 'flex',
    gap: 2,
    padding: '0 20px',
  },
  confidenceLabel: {
    fontFamily: fonts.headline,
    fontSize: '10px',
    fontWeight: 700,
    letterSpacing: '0.15em',
    padding: '4px 20px 0',
  },
  confidenceNote: {
    fontWeight: 400,
    fontSize: '9px',
    color: colors.outline,
    letterSpacing: '0.05em',
  },
  statsRow: {
    display: 'flex',
    gap: 12,
    padding: '12px 20px 0',
  },
  stat: {
    flex: 1,
    background: colors.surfaceContainerHigh,
    padding: '8px 10px',
    textAlign: 'center' as const,
  },
  statValue: {
    fontFamily: fonts.headline,
    fontSize: '1.1rem',
    fontWeight: 700,
    color: colors.onSurface,
  },
  statLabel: {
    fontFamily: fonts.headline,
    fontSize: '8px',
    letterSpacing: '0.15em',
    color: colors.outline,
    marginTop: 2,
  },
  divider: {
    height: 1,
    background: `${colors.outlineVariant}33`,
    margin: '12px 20px',
  },
  scrollArea: {
    flex: 1,
    overflowY: 'auto' as const,
    padding: '0 20px 20px',
  },
  loadingState: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '20px 0',
    justifyContent: 'center',
  },
  loadingText: {
    fontFamily: fonts.headline,
    fontSize: '10px',
    letterSpacing: '0.15em',
    color: colors.outline,
  },
  domainSection: {
    marginBottom: 12,
  },
  domainHeader: {
    fontFamily: fonts.headline,
    fontSize: '10px',
    fontWeight: 700,
    letterSpacing: '0.1em',
    marginBottom: 6,
  },
  signalCard: {
    background: colors.surfaceContainerHigh,
    padding: '8px 10px',
    marginBottom: 4,
  },
  signalHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  signalSeverity: {
    fontFamily: fonts.mono,
    fontSize: '12px',
    fontWeight: 700,
    color: colors.onSurface,
  },
  enrichBadge: {
    fontFamily: fonts.headline,
    fontSize: '8px',
    fontWeight: 600,
    letterSpacing: '0.1em',
    padding: '1px 5px',
  },
  signalTime: {
    fontFamily: fonts.mono,
    fontSize: '9px',
    color: colors.outline,
    marginLeft: 'auto',
  },
  signalReasoning: {
    fontFamily: fonts.body,
    fontSize: '12px',
    lineHeight: 1.5,
    color: colors.onSurfaceVariant,
  },
  analogueCard: {
    background: colors.surfaceContainerHigh,
    padding: '8px 10px',
    marginBottom: 4,
  },
  analogueTitle: {
    fontFamily: fonts.headline,
    fontSize: '11px',
    fontWeight: 600,
    color: colors.onSurface,
    marginBottom: 2,
  },
  analogueDesc: {
    fontFamily: fonts.body,
    fontSize: '10px',
    color: colors.onSurfaceVariant,
    lineHeight: 1.4,
    marginBottom: 4,
  },
  analogueMeta: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  matchBar: {
    flex: 1,
    height: 3,
    background: colors.surfaceContainerLowest,
    maxWidth: 80,
  },
  matchFill: {
    height: '100%',
    background: colors.primary,
  },
  matchPct: {
    fontFamily: fonts.mono,
    fontSize: '9px',
    fontWeight: 600,
    color: colors.primary,
  },
  analogueDate: {
    fontFamily: fonts.mono,
    fontSize: '9px',
    color: colors.outline,
    marginLeft: 'auto',
  },
  reportSection: {
    marginTop: 4,
  },
  reportHeader: {
    fontFamily: fonts.headline,
    fontSize: '10px',
    fontWeight: 700,
    letterSpacing: '0.2em',
    color: colors.primary,
    marginBottom: 6,
    marginTop: 12,
  },
  reportText: {
    fontFamily: fonts.body,
    fontSize: '13px',
    lineHeight: 1.7,
    color: `${colors.onSurface}cc`,
  },
  llmLoading: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '16px 0',
  },
  llmUnavailable: {
    fontFamily: fonts.body,
    fontSize: '12px',
    lineHeight: 1.5,
    color: colors.outline,
    padding: '8px 0',
    fontStyle: 'italic' as const,
  },
}

export default RegionIntelPanel
