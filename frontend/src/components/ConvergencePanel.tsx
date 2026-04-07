import React from 'react'
import { ConvergenceEvent } from '../types/vigil'
import { colors, fonts, glassPanel } from '../styles/tokens'

const SEVERITY_COLORS: Record<string, { bg: string; text: string }> = {
  CRITICAL: { bg: '#2a0a0a', text: '#ff716c' },
  HIGH: { bg: '#2a1a0a', text: '#FF8C42' },
  MEDIUM: { bg: '#2a2400', text: '#FAC775' },
  LOW: { bg: '#0a2a1a', text: '#adf0da' },
}

const DOMAIN_COLORS: Record<string, string> = colors.agentDomain

interface ConvergencePanelProps {
  event: ConvergenceEvent
  onClose: () => void
}

const ConvergencePanel: React.FC<ConvergencePanelProps> = ({ event, onClose }) => {
  const sev = SEVERITY_COLORS[event.severity] || SEVERITY_COLORS.LOW

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.panel} onClick={(e) => e.stopPropagation()}>
        {/* Close button */}
        <button style={styles.closeBtn} onClick={onClose}>
          <span className="material-symbols-outlined" style={{ fontSize: 16 }}>close</span>
        </button>

        {/* Header */}
        <div style={styles.header}>
          <span style={{
            ...styles.severityBadge,
            backgroundColor: sev.bg,
            color: sev.text,
          }}>
            {event.severity}
          </span>
          <div style={styles.headerTitle}>CONVERGENCE EVENT</div>
        </div>

        {/* Consensus Score */}
        <div style={styles.scoreSection}>
          <div style={styles.scoreValue}>{event.consensus_score.toFixed(1)}</div>
          <div style={styles.scoreLabel}>CONSENSUS SCORE</div>
          <div style={styles.scoreBar}>
            <div style={{
              ...styles.scoreBarFill,
              width: `${(event.consensus_score / 10) * 100}%`,
              backgroundColor: sev.text,
            }} />
          </div>
        </div>

        {/* Briefing */}
        <div style={styles.briefingSection}>
          <div style={styles.sectionLabel}>SITUATIONAL BRIEFING</div>
          <div style={{
            ...styles.briefing,
            borderLeft: `2px solid ${sev.text}`,
          }}>
            {event.briefing || 'Briefing pending...'}
          </div>
        </div>

        {/* Contributing domains */}
        <div style={styles.section}>
          <div style={styles.sectionLabel}>CONTRIBUTING DOMAINS</div>
          <div style={styles.domainPills}>
            {event.contributing_domains.map((domain) => (
              <span key={domain} style={{
                ...styles.pill,
                backgroundColor: (DOMAIN_COLORS[domain] || '#888') + '1a',
                color: DOMAIN_COLORS[domain] || '#888',
              }}>
                {domain.replace('Agent', '').toUpperCase()}
              </span>
            ))}
          </div>
        </div>

        {/* Contributing signals */}
        {event.contributing_signals && event.contributing_signals.length > 0 && (
          <div style={styles.section}>
            <div style={styles.sectionLabel}>AGENT ANALYSES</div>
            {event.contributing_signals.map((sig, idx) => (
              <div key={idx} style={styles.agentCard}>
                <div style={styles.agentHeader}>
                  <span style={{
                    ...styles.agentBadge,
                    color: DOMAIN_COLORS[sig.agent] || '#888',
                  }}>
                    {sig.agent}
                  </span>
                  <span style={styles.agentCoords}>
                    {sig.lat.toFixed(1)}°, {sig.lon.toFixed(1)}°
                  </span>
                </div>
                <div style={styles.agentReasoning}>{sig.reasoning}</div>
              </div>
            ))}
          </div>
        )}

        {/* Location */}
        <div style={styles.footer}>
          <span style={styles.footerCoords}>
            {event.lat.toFixed(2)}°{event.lat >= 0 ? 'N' : 'S'},{' '}
            {Math.abs(event.lon).toFixed(2)}°{event.lon >= 0 ? 'E' : 'W'}
          </span>
          {event.created_at && (
            <span style={styles.footerTime}>
              {new Date(event.created_at).toLocaleString()}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: 'fixed',
    top: 0,
    right: 0,
    bottom: 0,
    width: 420,
    zIndex: 100,
    background: 'linear-gradient(90deg, transparent, rgba(5,15,24,0.8))',
    display: 'flex',
    justifyContent: 'flex-end',
  },
  panel: {
    width: 400,
    height: '100vh',
    background: colors.surfaceContainerLow,
    overflowY: 'auto',
    padding: '20px 18px',
    position: 'relative',
  },
  closeBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    background: colors.surfaceContainerHigh,
    border: 'none',
    color: colors.onSurfaceVariant,
    width: 28,
    height: 28,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    marginBottom: 20,
  },
  severityBadge: {
    fontFamily: fonts.headline,
    fontSize: '10px',
    fontWeight: 700,
    letterSpacing: '0.12em',
    padding: '4px 10px',
    textTransform: 'uppercase' as const,
  },
  headerTitle: {
    fontFamily: fonts.headline,
    fontSize: '0.6875rem',
    fontWeight: 600,
    letterSpacing: '0.15em',
    color: colors.onSurfaceVariant,
  },
  scoreSection: {
    textAlign: 'center' as const,
    marginBottom: 24,
    padding: '16px 0',
    background: colors.surfaceContainerHigh,
  },
  scoreValue: {
    fontFamily: fonts.headline,
    fontSize: '3rem',
    fontWeight: 700,
    color: colors.onSurface,
    lineHeight: 1,
  },
  scoreLabel: {
    fontFamily: fonts.headline,
    fontSize: '10px',
    color: colors.outline,
    letterSpacing: '0.15em',
    marginTop: 4,
    textTransform: 'uppercase' as const,
  },
  scoreBar: {
    height: 3,
    background: colors.surfaceContainerLowest,
    margin: '10px 20px 0',
    overflow: 'hidden',
  },
  scoreBarFill: {
    height: '100%',
    transition: 'width 600ms ease-out',
  },
  briefingSection: {
    marginBottom: 20,
  },
  sectionLabel: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    fontWeight: 600,
    letterSpacing: '0.15em',
    color: colors.outline,
    marginBottom: 8,
    textTransform: 'uppercase' as const,
  },
  briefing: {
    fontFamily: fonts.body,
    fontSize: '0.8125rem',
    lineHeight: 1.7,
    color: colors.onSurfaceVariant,
    paddingLeft: 14,
    margin: 0,
    fontStyle: 'normal',
  },
  section: {
    marginBottom: 18,
  },
  domainPills: {
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: 6,
  },
  pill: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    fontWeight: 600,
    letterSpacing: '0.1em',
    padding: '3px 8px',
  },
  agentCard: {
    background: colors.surfaceContainerHigh,
    padding: '10px 12px',
    marginBottom: 6,
  },
  agentHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  agentBadge: {
    fontFamily: fonts.headline,
    fontSize: '10px',
    fontWeight: 600,
  },
  agentCoords: {
    fontFamily: fonts.mono,
    fontSize: '9px',
    color: colors.outline,
  },
  agentReasoning: {
    fontFamily: fonts.body,
    fontSize: '0.75rem',
    lineHeight: 1.5,
    color: colors.onSurfaceVariant,
  },
  footer: {
    display: 'flex',
    justifyContent: 'space-between',
    paddingTop: 12,
    background: colors.surfaceContainer,
    margin: '0 -18px',
    padding: '12px 18px 0',
  },
  footerCoords: {
    fontFamily: fonts.mono,
    fontSize: '10px',
    color: colors.outline,
  },
  footerTime: {
    fontFamily: fonts.mono,
    fontSize: '10px',
    color: colors.outline,
    opacity: 0.6,
  },
}

export default ConvergencePanel
