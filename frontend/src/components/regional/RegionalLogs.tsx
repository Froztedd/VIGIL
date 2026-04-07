import React from 'react'
import { colors, fonts, glassPanel } from '../../styles/tokens'
import { AgentRun } from '../../types/vigil'

interface RegionalLogsProps {
  signals: AgentRun[]
}

const DOMAIN_COLORS: Record<string, string> = colors.agentDomain

const RegionalLogs: React.FC<RegionalLogsProps> = ({ signals }) => {
  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span className="material-symbols-outlined" style={{ fontSize: 16, color: colors.primary }}>description</span>
        <span style={styles.headerText}>REGIONAL AGENT LOGS</span>
      </div>

      <div style={styles.scrollArea}>
        {signals.length === 0 ? (
          <div style={styles.empty}>No signals in this sector</div>
        ) : (
          signals.map((sig) => {
            const agentColor = DOMAIN_COLORS[sig.agent_name] || colors.outline
            return (
              <div key={sig.id} style={{ ...styles.logEntry, borderLeft: `2px solid ${agentColor}` }}>
                <div style={styles.logHeader}>
                  <span style={{ ...styles.logTitle, color: agentColor }}>{sig.agent_name}</span>
                  <span style={styles.logTime}>
                    {new Date(sig.created_at).toISOString().slice(11, 19)} UTC
                  </span>
                </div>
                <div style={styles.logDesc}>{sig.reasoning}</div>
                <div style={styles.logMeta}>
                  <span style={{ ...styles.chip, background: `${agentColor}1a`, color: agentColor }}>
                    SEV {sig.severity_score.toFixed(1)}
                  </span>
                  <span style={styles.chip}>
                    {sig.lat.toFixed(2)}°, {sig.lon.toFixed(2)}°
                  </span>
                </div>
              </div>
            )
          })
        )}
      </div>

      <div style={styles.liveIndicator}>
        <span style={styles.liveDot} />
        <span style={styles.liveText}>LIVE FEED ACTIVE</span>
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    ...glassPanel,
    background: 'rgba(23, 39, 53, 0.6)',
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '14px 16px 10px',
  },
  headerText: {
    fontFamily: fonts.headline,
    fontSize: '0.6875rem',
    fontWeight: 600,
    letterSpacing: '0.15em',
    color: colors.onSurfaceVariant,
    textTransform: 'uppercase' as const,
  },
  scrollArea: {
    flex: 1,
    overflowY: 'auto',
    padding: '0 12px',
  },
  empty: {
    fontFamily: fonts.body,
    fontSize: '0.75rem',
    color: colors.onSurfaceVariant,
    opacity: 0.5,
    padding: '24px 0',
    textAlign: 'center',
  },
  logEntry: {
    padding: '10px 12px',
    marginBottom: 6,
    background: colors.surfaceContainerHigh,
  },
  logHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  logTitle: {
    fontFamily: fonts.headline,
    fontSize: '0.6875rem',
    fontWeight: 600,
    letterSpacing: '0.05em',
  },
  logTime: {
    fontFamily: fonts.mono,
    fontSize: '10px',
    color: colors.outline,
  },
  logDesc: {
    fontFamily: fonts.body,
    fontSize: '0.75rem',
    lineHeight: 1.5,
    color: colors.onSurfaceVariant,
    marginBottom: 6,
  },
  logMeta: {
    display: 'flex',
    gap: 6,
  },
  chip: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    fontWeight: 500,
    letterSpacing: '0.1em',
    padding: '2px 8px',
    background: colors.surfaceBright,
    color: colors.onSurfaceVariant,
  },
  liveIndicator: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '10px 16px',
  },
  liveDot: {
    width: 6,
    height: 6,
    background: colors.error,
    animation: 'pulse 2s infinite',
  },
  liveText: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    fontWeight: 600,
    letterSpacing: '0.15em',
    color: colors.error,
    textTransform: 'uppercase' as const,
  },
}

export default RegionalLogs
