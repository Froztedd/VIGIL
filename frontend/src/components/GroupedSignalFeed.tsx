import React, { useMemo } from 'react'
import { AgentRun, RegionCluster } from '../types/vigil'
import { getSectorName } from '../utils/sectors'
import { colors, fonts } from '../styles/tokens'

const DOMAIN_ICONS: Record<string, string> = {
  flight: '✈',
  news: '◆',
  maritime: '⚓',
  finance: '$',
  social: '◉',
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLon = (lon2 - lon1) * Math.PI / 180
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function clusterSignals(runs: AgentRun[], radiusKm: number = 500): RegionCluster[] {
  const clusters: { lat: number; lon: number; signals: AgentRun[] }[] = []

  for (const run of runs) {
    let placed = false
    for (const c of clusters) {
      if (haversineKm(run.lat, run.lon, c.lat, c.lon) <= radiusKm) {
        c.signals.push(run)
        const n = c.signals.length
        c.lat = c.signals.reduce((a, s) => a + s.lat, 0) / n
        c.lon = c.signals.reduce((a, s) => a + s.lon, 0) / n
        placed = true
        break
      }
    }
    if (!placed) {
      clusters.push({ lat: run.lat, lon: run.lon, signals: [run] })
    }
  }

  return clusters.map((c, i) => {
    const domains = [...new Set(c.signals.map(s => s.agent_name.replace('Agent', '').toLowerCase()))]
    const avgSev = c.signals.reduce((a, s) => a + s.severity_score, 0) / c.signals.length
    return {
      id: `cluster-${i}`,
      sector_name: getSectorName(c.lat, c.lon),
      lat: c.lat,
      lon: c.lon,
      domains,
      signals: c.signals,
      avg_severity: Math.round(avgSev * 10) / 10,
      total_signals: c.signals.length,
    }
  }).sort((a, b) => {
    if (b.domains.length !== a.domains.length) return b.domains.length - a.domains.length
    return b.avg_severity - a.avg_severity
  })
}

function severityColor(score: number): string {
  if (score < 4) return colors.secondary
  if (score < 7) return colors.social
  return colors.error
}

interface GroupedSignalFeedProps {
  agentRuns: AgentRun[]
  onRegionClick: (lat: number, lon: number) => void
}

const GroupedSignalFeed: React.FC<GroupedSignalFeedProps> = ({ agentRuns, onRegionClick }) => {
  // Only cluster signals from last 6 hours
  const recentRuns = useMemo(() => {
    const cutoff = Date.now() - 6 * 3600000
    return agentRuns.filter(r => new Date(r.created_at).getTime() > cutoff)
  }, [agentRuns])

  const clusters = useMemo(() => clusterSignals(recentRuns), [recentRuns])

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span className="material-symbols-outlined" style={styles.headerIcon}>sensors</span>
        <span style={styles.headerTitle}>SIGNAL FEED</span>
        <span style={styles.headerCount}>{clusters.length} regions</span>
      </div>

      <div style={styles.scrollArea}>
        {clusters.length === 0 && (
          <div style={styles.emptyState}>
            <span className="material-symbols-outlined" style={styles.emptyIcon}>sync</span>
            <div style={styles.emptyText}>Awaiting signals...</div>
            <div style={styles.emptySubtext}>Agents are scanning global data streams</div>
          </div>
        )}

        {clusters.map(cluster => (
          <button
            key={cluster.id}
            style={styles.card}
            onClick={() => onRegionClick(cluster.lat, cluster.lon)}
          >
            {/* Card header */}
            <div style={styles.cardHeader}>
              <span style={styles.regionName}>{cluster.sector_name}</span>
              <span style={styles.agentCount}>
                {cluster.domains.length} agent{cluster.domains.length !== 1 ? 's' : ''} active
              </span>
            </div>

            {/* Domain signals */}
            <div style={styles.domainList}>
              {cluster.domains.map(domain => {
                const domainSignals = cluster.signals.filter(
                  s => s.agent_name.replace('Agent', '').toLowerCase() === domain
                )
                const topSignal = domainSignals.sort((a, b) => b.severity_score - a.severity_score)[0]
                if (!topSignal) return null

                return (
                  <div key={domain} style={styles.domainRow}>
                    <span style={{
                      ...styles.domainIcon,
                      color: (colors.domain as Record<string, string>)[domain] || colors.primary,
                    }}>
                      {DOMAIN_ICONS[domain]}
                    </span>
                    <span style={{
                      ...styles.domainLabel,
                      color: (colors.domain as Record<string, string>)[domain] || colors.primary,
                    }}>
                      {domain.charAt(0).toUpperCase() + domain.slice(1)}:
                    </span>
                    <span style={styles.domainSummary}>
                      {topSignal.reasoning.slice(0, 60)}{topSignal.reasoning.length > 60 ? '...' : ''}
                    </span>
                    <span style={{
                      ...styles.domainSev,
                      color: severityColor(topSignal.severity_score),
                    }}>
                      {topSignal.severity_score.toFixed(1)}
                    </span>
                  </div>
                )
              })}
            </div>

            {/* Footer */}
            <div style={styles.cardFooter}>
              <span style={styles.clickHint}>Click to view full intelligence report →</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    width: 340,
    minWidth: 340,
    height: '100%',
    background: colors.surfaceContainerLow,
    display: 'flex',
    flexDirection: 'column',
    zIndex: 10,
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '16px 16px 12px',
    background: colors.surfaceContainer,
  },
  headerIcon: {
    color: colors.secondary,
    fontSize: 16,
  },
  headerTitle: {
    fontFamily: fonts.headline,
    fontSize: '0.6875rem',
    fontWeight: 600,
    letterSpacing: '0.15em',
    color: colors.onSurfaceVariant,
    textTransform: 'uppercase' as const,
  },
  headerCount: {
    marginLeft: 'auto',
    fontFamily: fonts.mono,
    fontSize: '0.6875rem',
    color: colors.outline,
    background: colors.surfaceContainerLowest,
    padding: '2px 8px',
  },
  scrollArea: {
    flex: 1,
    overflowY: 'auto' as const,
    padding: '8px 10px',
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    justifyContent: 'center',
    height: 200,
    opacity: 0.5,
  },
  emptyIcon: {
    fontSize: 28,
    color: colors.onSurfaceVariant,
    marginBottom: 12,
  },
  emptyText: {
    fontSize: '0.875rem',
    fontFamily: fonts.body,
    fontWeight: 500,
    color: colors.onSurfaceVariant,
  },
  emptySubtext: {
    fontSize: '0.6875rem',
    fontFamily: fonts.body,
    color: colors.outline,
    marginTop: 4,
  },
  card: {
    display: 'flex',
    flexDirection: 'column' as const,
    width: '100%',
    background: colors.surfaceContainerHigh,
    border: 'none',
    borderLeft: `3px solid ${colors.primary}`,
    padding: '10px 12px',
    marginBottom: 6,
    cursor: 'pointer',
    textAlign: 'left' as const,
    transition: 'background 150ms',
  },
  cardHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  regionName: {
    fontFamily: fonts.headline,
    fontSize: '11px',
    fontWeight: 700,
    letterSpacing: '0.08em',
    color: colors.onSurface,
    textTransform: 'uppercase' as const,
  },
  agentCount: {
    fontFamily: fonts.mono,
    fontSize: '9px',
    color: colors.outline,
    background: colors.surfaceContainerLowest,
    padding: '2px 6px',
  },
  domainList: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 3,
  },
  domainRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
  },
  domainIcon: {
    fontSize: '10px',
    width: 14,
    textAlign: 'center' as const,
  },
  domainLabel: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    fontWeight: 600,
    minWidth: 55,
  },
  domainSummary: {
    fontFamily: fonts.body,
    fontSize: '10px',
    color: colors.onSurfaceVariant,
    flex: 1,
    overflow: 'hidden' as const,
    textOverflow: 'ellipsis' as const,
    whiteSpace: 'nowrap' as const,
  },
  domainSev: {
    fontFamily: fonts.mono,
    fontSize: '10px',
    fontWeight: 700,
    minWidth: 24,
    textAlign: 'right' as const,
  },
  cardFooter: {
    marginTop: 6,
    paddingTop: 4,
    borderTop: `1px solid ${colors.outlineVariant}22`,
  },
  clickHint: {
    fontFamily: fonts.body,
    fontSize: '9px',
    color: colors.primary,
    opacity: 0.7,
  },
}

export default GroupedSignalFeed
