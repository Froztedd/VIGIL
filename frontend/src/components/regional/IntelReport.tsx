import React from 'react'
import { colors, fonts, glassPanel } from '../../styles/tokens'

interface IntelReportProps {
  sector: string
  summary: string | null
  analogues: { title: string; match: number; description: string }[]
  conflictProbability: number | null
}

const IntelReport: React.FC<IntelReportProps> = ({ sector, summary, analogues, conflictProbability }) => {
  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span className="material-symbols-outlined" style={{ fontSize: 16, color: colors.primary }}>shield</span>
        <span style={styles.headerText}>INTEL REPORT</span>
      </div>

      <div style={styles.scrollArea}>
        {/* Executive Summary */}
        <div style={styles.section}>
          <div style={styles.sectionLabel}>EXECUTIVE SUMMARY</div>
          <div style={styles.summaryText}>
            {summary || 'Awaiting intelligence analysis for this sector...'}
          </div>
        </div>

        {/* Historical Analogues */}
        <div style={styles.section}>
          <div style={styles.sectionLabel}>HISTORICAL ANALOGUES</div>
          {analogues.length === 0 ? (
            <div style={styles.emptyAnalogues}>No analogues found</div>
          ) : (
            analogues.map((a, idx) => (
              <div key={idx} style={styles.analogueCard}>
                <div style={styles.analogueHeader}>
                  <span style={styles.analogueTitle}>{a.title}</span>
                  <span style={styles.analogueMatch}>{a.match}%</span>
                </div>
                <div style={styles.analogueDesc}>{a.description}</div>
                <div style={styles.matchBar}>
                  <div style={{ ...styles.matchBarFill, width: `${a.match}%` }} />
                </div>
              </div>
            ))
          )}
        </div>

        {/* Conflict Probability */}
        {conflictProbability !== null && (
          <div style={styles.section}>
            <div style={styles.sectionLabel}>CONFLICT PROBABILITY</div>
            <div style={styles.probValue}>
              {conflictProbability}%
            </div>
            <div style={styles.probBar}>
              <div style={{
                ...styles.probBarFill,
                width: `${conflictProbability}%`,
                background: conflictProbability > 70 ? colors.error : conflictProbability > 40 ? colors.social : colors.secondary,
              }} />
            </div>
          </div>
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
    padding: '0 16px 16px',
  },
  section: {
    marginBottom: 20,
  },
  sectionLabel: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    fontWeight: 600,
    letterSpacing: '0.15em',
    color: colors.outline,
    textTransform: 'uppercase' as const,
    marginBottom: 8,
  },
  summaryText: {
    fontFamily: fonts.body,
    fontSize: '0.8125rem',
    lineHeight: 1.7,
    color: colors.onSurfaceVariant,
  },
  emptyAnalogues: {
    fontFamily: fonts.body,
    fontSize: '0.75rem',
    color: colors.outline,
    opacity: 0.5,
  },
  analogueCard: {
    background: colors.surfaceContainerHigh,
    padding: '10px 12px',
    marginBottom: 6,
    borderLeft: `2px solid ${colors.tertiary}`,
  },
  analogueHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  analogueTitle: {
    fontFamily: fonts.headline,
    fontSize: '0.6875rem',
    fontWeight: 600,
    color: colors.onSurface,
  },
  analogueMatch: {
    fontFamily: fonts.mono,
    fontSize: '0.6875rem',
    fontWeight: 700,
    color: colors.tertiary,
  },
  analogueDesc: {
    fontFamily: fonts.body,
    fontSize: '0.75rem',
    lineHeight: 1.4,
    color: colors.onSurfaceVariant,
    marginBottom: 6,
  },
  matchBar: {
    height: 2,
    background: colors.surfaceContainerLowest,
    overflow: 'hidden',
  },
  matchBarFill: {
    height: '100%',
    background: colors.tertiary,
  },
  probValue: {
    fontFamily: fonts.headline,
    fontSize: '2.5rem',
    fontWeight: 700,
    color: colors.error,
    lineHeight: 1,
    marginBottom: 8,
  },
  probBar: {
    height: 4,
    background: colors.surfaceContainerLowest,
    overflow: 'hidden',
  },
  probBarFill: {
    height: '100%',
    transition: 'width 500ms ease-out',
  },
}

export default IntelReport
