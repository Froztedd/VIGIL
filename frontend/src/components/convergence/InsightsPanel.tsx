import React, { useEffect, useMemo, useState } from 'react'
import { ActionableInsight } from '../../types/vigil'
import { colors, fonts } from '../../styles/tokens'

const API_BASE = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:8000'

interface InsightsPanelProps {
  onRegionDrillDown?: (lat: number, lon: number) => void
}

const urgencyColor: Record<string, string> = {
  CRITICAL: colors.error,
  HIGH: '#FF8C42',
  MONITOR: colors.social,
  WATCH: colors.secondary,
}

const InsightsPanel: React.FC<InsightsPanelProps> = ({ onRegionDrillDown }) => {
  const [insights, setInsights] = useState<ActionableInsight[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    const fetchInsights = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/insights/active?hours=6`)
        if (res.ok && !cancelled) {
          const data = await res.json()
          setInsights((data.insights || []).slice(0, 4))
          setLoading(false)
          return
        }
      } catch {}
      if (!cancelled) {
        setInsights([])
        setLoading(false)
      }
    }

    fetchInsights()
    const interval = setInterval(fetchInsights, 30000)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [])

  const hasDegraded = useMemo(() => insights.some(i => i.confidence < 0.6), [insights])

  return (
    <div style={styles.panel}>
      <div style={styles.headerRow}>
        <span style={styles.header}>ACTIONABLE_INSIGHTS</span>
        <span style={styles.count}>{insights.length}</span>
      </div>

      {hasDegraded && (
        <div style={styles.degradedBox}>
          LIMITED DATA: one or more regions are below 3-source corroboration
        </div>
      )}

      {loading && <div style={styles.empty}>Generating insights...</div>}
      {!loading && insights.length === 0 && <div style={styles.empty}>No active insights yet</div>}

      <div style={styles.list}>
        {insights.map(insight => {
          const color = urgencyColor[insight.urgency] || colors.outline
          const confidencePct = Math.round(insight.confidence * 100)
          return (
            <div key={insight.id} style={{ ...styles.card, borderLeft: `3px solid ${color}` }}>
              <div style={styles.cardTop}>
                <span style={{ ...styles.urgency, color }}>{insight.urgency}</span>
                <span style={styles.timeTag}>{insight.time_sensitivity}</span>
              </div>

              <div style={styles.region}>{insight.region_name}</div>
              <div style={styles.summary}>{insight.summary}</div>

              <div style={styles.pills}>
                {insight.contributing_domains.map(d => (
                  <span key={d} style={styles.pill}>{d.toUpperCase()}</span>
                ))}
              </div>

              <div style={styles.actionLabel}>RECOMMENDED ACTION</div>
              <div style={styles.actionText}>{insight.recommended_action}</div>

              <div style={styles.confidenceRow}>
                <div style={styles.confTrack}>
                  <div
                    style={{
                      ...styles.confFill,
                      width: `${confidencePct}%`,
                      background: confidencePct < 60 ? '#F59E0B' : colors.secondary,
                    }}
                  />
                </div>
                <span style={styles.confVal}>{confidencePct}%</span>
              </div>

              <button
                style={styles.drillBtn}
                onClick={() => onRegionDrillDown?.(insight.lat, insight.lon)}
              >
                DRILL INTO REGION
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  panel: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 360,
    maxHeight: 'calc(100% - 28px)',
    overflowY: 'auto',
    background: `${colors.surfaceContainerLow}e6`,
    backdropFilter: 'blur(8px)',
    padding: 10,
    zIndex: 20,
  },
  headerRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  header: {
    fontFamily: fonts.headline,
    fontSize: '10px',
    fontWeight: 700,
    letterSpacing: '0.14em',
    color: colors.onSurfaceVariant,
  },
  count: {
    fontFamily: fonts.mono,
    fontSize: '10px',
    color: colors.primary,
  },
  degradedBox: {
    fontFamily: fonts.headline,
    fontSize: '8px',
    letterSpacing: '0.08em',
    color: '#F59E0B',
    background: '#3b2a0a88',
    padding: '6px 8px',
    marginBottom: 8,
  },
  empty: {
    padding: 10,
    fontFamily: fonts.body,
    fontSize: '12px',
    color: colors.outline,
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  },
  card: {
    background: colors.surfaceContainer,
    padding: 10,
  },
  cardTop: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  urgency: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    fontWeight: 700,
    letterSpacing: '0.12em',
  },
  timeTag: {
    fontFamily: fonts.mono,
    fontSize: '9px',
    color: colors.outline,
  },
  region: {
    fontFamily: fonts.headline,
    fontSize: '13px',
    fontWeight: 700,
    color: colors.onSurface,
    marginBottom: 4,
  },
  summary: {
    fontFamily: fonts.body,
    fontSize: '11px',
    color: colors.onSurfaceVariant,
    lineHeight: 1.35,
  },
  pills: {
    display: 'flex',
    gap: 4,
    flexWrap: 'wrap',
    marginTop: 6,
    marginBottom: 6,
  },
  pill: {
    fontFamily: fonts.headline,
    fontSize: '8px',
    letterSpacing: '0.1em',
    color: colors.primary,
    border: `1px solid ${colors.primary}55`,
    padding: '2px 6px',
  },
  actionLabel: {
    fontFamily: fonts.headline,
    fontSize: '8px',
    letterSpacing: '0.12em',
    color: colors.outline,
    marginBottom: 2,
  },
  actionText: {
    fontFamily: fonts.body,
    fontSize: '11px',
    color: colors.onSurface,
    lineHeight: 1.35,
  },
  confidenceRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  confTrack: {
    flex: 1,
    height: 4,
    background: colors.surfaceContainerHighest,
  },
  confFill: {
    height: '100%',
  },
  confVal: {
    fontFamily: fonts.mono,
    fontSize: '9px',
    color: colors.onSurfaceVariant,
    width: 30,
    textAlign: 'right',
  },
  drillBtn: {
    marginTop: 8,
    width: '100%',
    border: `1px solid ${colors.primary}66`,
    background: 'transparent',
    color: colors.primary,
    fontFamily: fonts.headline,
    fontSize: '9px',
    letterSpacing: '0.14em',
    padding: '6px 0',
    cursor: 'pointer',
  },
}

export default InsightsPanel
