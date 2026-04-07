import React from 'react'
import { colors, fonts, glassPanel } from '../../styles/tokens'

interface SignalVelocityChartProps {
  buckets: { time: string; count: number }[]
  currentRate: number
  baselineRate: number
}

const SignalVelocityChart: React.FC<SignalVelocityChartProps> = ({ buckets, currentRate, baselineRate }) => {
  const maxCount = Math.max(...buckets.map(b => b.count), 1)

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <span className="material-symbols-outlined" style={{ fontSize: 16, color: colors.primary }}>timeline</span>
          <span style={styles.headerText}>SIGNAL VELOCITY // LAST 6 HOURS</span>
        </div>
        <div style={styles.headerRight}>
          <span style={styles.rateLabel}>CURRENT: </span>
          <span style={{ ...styles.rateValue, color: colors.primary }}>{currentRate}/hr</span>
          <span style={styles.rateSep}>|</span>
          <span style={styles.rateLabel}>BASELINE: </span>
          <span style={{ ...styles.rateValue, color: colors.onSurfaceVariant }}>{baselineRate}/hr</span>
        </div>
      </div>

      <div style={styles.chartArea}>
        {buckets.map((bucket, idx) => {
          const heightPct = (bucket.count / maxCount) * 100
          const intensity = bucket.count / maxCount
          let barColor = `${colors.primary}33`
          if (intensity > 0.7) barColor = colors.error
          else if (intensity > 0.4) barColor = `${colors.primary}80`

          return (
            <div key={idx} style={styles.barCol}>
              <div
                style={{
                  ...styles.bar,
                  height: `${heightPct}%`,
                  background: barColor,
                }}
              />
              {idx % 4 === 0 && (
                <span style={styles.barLabel}>{bucket.time}</span>
              )}
            </div>
          )
        })}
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
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '12px 16px 8px',
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  },
  headerText: {
    fontFamily: fonts.headline,
    fontSize: '0.6875rem',
    fontWeight: 600,
    letterSpacing: '0.12em',
    color: colors.onSurfaceVariant,
    textTransform: 'uppercase' as const,
  },
  headerRight: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
  },
  rateLabel: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    color: colors.outline,
    letterSpacing: '0.1em',
  },
  rateValue: {
    fontFamily: fonts.mono,
    fontSize: '0.6875rem',
    fontWeight: 600,
  },
  rateSep: {
    color: colors.outlineVariant,
    margin: '0 6px',
    opacity: 0.3,
  },
  chartArea: {
    flex: 1,
    display: 'flex',
    alignItems: 'flex-end',
    gap: 2,
    padding: '0 16px 8px',
    minHeight: 100,
  },
  barCol: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: '100%',
    position: 'relative',
  },
  bar: {
    width: '100%',
    minHeight: 2,
    transition: 'height 300ms ease-out',
  },
  barLabel: {
    fontFamily: fonts.mono,
    fontSize: '8px',
    color: colors.outline,
    opacity: 0.5,
    marginTop: 4,
    position: 'absolute',
    bottom: -12,
  },
}

export default SignalVelocityChart
