import React from 'react'
import { colors, fonts, glassPanel } from '../../styles/tokens'
import { ConvergenceEvent } from '../../types/vigil'

interface ConvergenceLogProps {
  events: ConvergenceEvent[]
  selectedId: string | null
  onSelect: (id: string) => void
}

const ConvergenceLog: React.FC<ConvergenceLogProps> = ({ events, selectedId, onSelect }) => {
  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span style={styles.headerTitle}>CONVERGENCE_LOG_EXPORT</span>
        <span style={styles.queryCount}>
          QUERY RESPONSE: {events.length} ENTITIES LOCATED
        </span>
      </div>

      <div style={styles.tableHead}>
        <span style={{ ...styles.th, flex: 2 }}>ENTITY_ID</span>
        <span style={{ ...styles.th, flex: 1.5 }}>DOMAIN</span>
        <span style={{ ...styles.th, flex: 2 }}>GEO_REGION</span>
        <span style={{ ...styles.th, flex: 1 }}>CONSENSUS</span>
      </div>

      <div style={styles.scrollArea}>
        {events.length === 0 ? (
          <div style={styles.empty}>No convergence events match filters</div>
        ) : (
          events.map(ev => {
            const isSelected = ev.id === selectedId
            return (
              <button
                key={ev.id}
                style={{
                  ...styles.row,
                  background: isSelected ? colors.surfaceContainerHighest : colors.surfaceContainerHigh,
                  borderLeft: isSelected ? `2px solid ${colors.primary}` : '2px solid transparent',
                }}
                onClick={() => onSelect(ev.id)}
              >
                <span style={{ ...styles.td, flex: 2 }}>
                  {ev.id.slice(0, 12)}...
                </span>
                <span style={{ ...styles.td, flex: 1.5 }}>
                  {ev.contributing_domains.slice(0, 2).map(d => d.replace('Agent', '')).join(', ')}
                </span>
                <span style={{ ...styles.td, flex: 2 }}>
                  {ev.lat.toFixed(1)}°, {ev.lon.toFixed(1)}°
                </span>
                <span style={{
                  ...styles.td, flex: 1,
                  color: ev.consensus_score >= 7 ? colors.error : ev.consensus_score >= 5 ? colors.social : colors.onSurface,
                  fontWeight: 600,
                }}>
                  {ev.consensus_score.toFixed(1)}
                </span>
              </button>
            )
          })
        )}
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
    padding: '14px 16px 8px',
  },
  headerTitle: {
    fontFamily: fonts.headline,
    fontSize: '0.6875rem',
    fontWeight: 600,
    letterSpacing: '0.15em',
    color: colors.onSurfaceVariant,
    display: 'block',
    marginBottom: 4,
  },
  queryCount: {
    fontFamily: fonts.mono,
    fontSize: '10px',
    color: colors.primary,
    letterSpacing: '0.05em',
  },
  tableHead: {
    display: 'flex',
    padding: '8px 16px',
    background: colors.surfaceContainer,
  },
  th: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    fontWeight: 600,
    letterSpacing: '0.15em',
    color: colors.outline,
    textTransform: 'uppercase' as const,
  },
  scrollArea: {
    flex: 1,
    overflowY: 'auto',
    padding: '4px 8px',
  },
  empty: {
    fontFamily: fonts.body,
    fontSize: '0.75rem',
    color: colors.onSurfaceVariant,
    opacity: 0.5,
    padding: '24px 16px',
    textAlign: 'center',
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    padding: '8px',
    marginBottom: 2,
    border: 'none',
    cursor: 'pointer',
    width: '100%',
    textAlign: 'left' as const,
    transition: 'background 150ms',
  },
  td: {
    fontFamily: fonts.mono,
    fontSize: '10px',
    color: colors.onSurface,
  },
}

export default ConvergenceLog
