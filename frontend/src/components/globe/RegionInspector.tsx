import React from 'react'
import { colors, fonts, glassPanel } from '../../styles/tokens'
import { getSectorName, formatCoords } from '../../utils/sectors'
import { AgentRun } from '../../types/vigil'

interface RegionInspectorProps {
  lat: number
  lon: number
  nearbySignals: AgentRun[]
  screenPosition: { x: number; y: number }
  onClose: () => void
  onDrillDown: (lat: number, lon: number) => void
}

const DOMAIN_COLORS: Record<string, string> = {
  FlightAgent: '#96c8fd',
  NewsAgent: '#ff716c',
  MaritimeAgent: '#adf0da',
  FinanceAgent: '#c0b9fe',
  SocialAgent: '#FAC775',
}

const RegionInspector: React.FC<RegionInspectorProps> = ({
  lat, lon, nearbySignals, screenPosition, onClose, onDrillDown,
}) => {
  const sector = getSectorName(lat, lon)
  const coordStr = formatCoords(lat, lon)

  return (
    <div
      style={{
        ...styles.container,
        left: screenPosition.x + 16,
        top: screenPosition.y - 20,
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <button style={styles.closeBtn} onClick={onClose}>
        <span className="material-symbols-outlined" style={{ fontSize: 14 }}>close</span>
      </button>

      <div style={styles.coordsLine}>{coordStr}</div>
      <div style={styles.sectorLine}>{sector}</div>

      <div style={styles.signalHeader}>RECENT SIGNALS IN SECTOR</div>

      {nearbySignals.length === 0 ? (
        <div style={styles.noSignals}>No recent signals detected</div>
      ) : (
        nearbySignals.slice(0, 5).map((sig) => (
          <div key={sig.id} style={{
            ...styles.signalRow,
            borderLeft: `2px solid ${DOMAIN_COLORS[sig.agent_name] || colors.outline}`,
          }}>
            <div style={styles.signalTitle}>{sig.agent_name}</div>
            <div style={styles.signalScore}>
              {sig.severity_score.toFixed(1)}
            </div>
          </div>
        ))
      )}

      <button style={styles.drillBtn} onClick={() => onDrillDown(lat, lon)}>
        DRILL INTO REGION →
      </button>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    position: 'absolute',
    ...glassPanel,
    background: 'rgba(18, 33, 45, 0.85)',
    padding: '14px 16px',
    minWidth: 220,
    maxWidth: 280,
    zIndex: 30,
  },
  closeBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    background: 'none',
    border: 'none',
    color: colors.onSurfaceVariant,
    cursor: 'pointer',
    padding: 2,
  },
  coordsLine: {
    fontFamily: fonts.mono,
    fontSize: '0.6875rem',
    color: colors.onSurfaceVariant,
    letterSpacing: '0.05em',
    marginBottom: 2,
  },
  sectorLine: {
    fontFamily: fonts.headline,
    fontSize: '0.75rem',
    fontWeight: 700,
    color: colors.primary,
    letterSpacing: '0.12em',
    marginBottom: 12,
  },
  signalHeader: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    fontWeight: 600,
    letterSpacing: '0.15em',
    color: colors.outline,
    textTransform: 'uppercase' as const,
    marginBottom: 8,
  },
  noSignals: {
    fontFamily: fonts.body,
    fontSize: '0.75rem',
    color: colors.onSurfaceVariant,
    opacity: 0.5,
    padding: '8px 0',
  },
  signalRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '4px 8px',
    marginBottom: 3,
    background: colors.surfaceContainerHigh,
  },
  signalTitle: {
    fontFamily: fonts.headline,
    fontSize: '10px',
    fontWeight: 500,
    color: colors.onSurface,
    letterSpacing: '0.05em',
  },
  signalScore: {
    fontFamily: fonts.mono,
    fontSize: '10px',
    fontWeight: 600,
    color: colors.error,
  },
  drillBtn: {
    width: '100%',
    marginTop: 10,
    background: 'linear-gradient(135deg, #96c8fd, #2a4a6b)',
    color: colors.onPrimaryContainer,
    fontFamily: fonts.headline,
    fontSize: '10px',
    fontWeight: 700,
    letterSpacing: '0.15em',
    textTransform: 'uppercase' as const,
    padding: '8px 0',
    border: 'none',
    cursor: 'pointer',
  },
}

export default RegionInspector
