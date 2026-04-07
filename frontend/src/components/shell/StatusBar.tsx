import React, { useState, useEffect } from 'react'
import { colors, fonts } from '../../styles/tokens'

const StatusBar: React.FC = () => {
  const [utcTime, setUtcTime] = useState('')

  useEffect(() => {
    const tick = () => {
      const now = new Date()
      setUtcTime(now.toISOString().replace('T', ' ').slice(0, 19) + ' UTC')
    }
    tick()
    const interval = setInterval(tick, 1000)
    return () => clearInterval(interval)
  }, [])

  return (
    <footer style={styles.footer}>
      <div style={styles.left}>
        <span style={styles.text}>VIGIL_CORE_REL: 0.11.2-STABLE</span>
        <span style={styles.sep}>|</span>
        <span style={{ ...styles.text, color: colors.secondary }}>STATUS: OPERATIONAL</span>
        <span style={styles.sep}>|</span>
        <span style={styles.dotGreen} />
        <span style={styles.text}>SYNCED TO GLOBAL CLOCK</span>
      </div>
      <div style={styles.right}>
        <span style={styles.text}>SYSTEM_STABLE</span>
        <span style={styles.sep}>|</span>
        <span style={styles.text}>LATENCY: 14ms</span>
        <span style={styles.sep}>|</span>
        <span style={styles.text}>{utcTime}</span>
      </div>
    </footer>
  )
}

const styles: Record<string, React.CSSProperties> = {
  footer: {
    width: '100%',
    height: 40,
    background: colors.surfaceContainerLowest,
    borderTop: `1px solid ${colors.outlineVariant}26`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0 16px',
    flexShrink: 0,
  },
  left: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  },
  right: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  },
  text: {
    fontFamily: fonts.mono,
    fontSize: '9px',
    color: colors.onSurfaceVariant,
    opacity: 0.6,
    letterSpacing: '0.05em',
  },
  sep: {
    fontFamily: fonts.mono,
    fontSize: '9px',
    color: colors.outlineVariant,
    opacity: 0.3,
  },
  dotGreen: {
    width: 5,
    height: 5,
    background: colors.secondary,
    display: 'inline-block',
  },
}

export default StatusBar
