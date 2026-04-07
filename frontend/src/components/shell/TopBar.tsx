import React, { useState, useEffect } from 'react'
import { colors, fonts } from '../../styles/tokens'
import { WorkerHealth } from '../../types/vigil'

const API_BASE = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:8000'

const AGENT_ORDER = ['flight', 'maritime', 'news', 'finance', 'social']
const AGENT_COLORS: Record<string, string> = colors.domain as Record<string, string>

interface TopBarProps {
  onSearchClick?: () => void
}

function statusDotColor(status: string): string {
  if (status === 'active') return colors.secondary
  if (status === 'throttled' || status === 'market_closed') return colors.social
  return colors.outline
}

const TopBar: React.FC<TopBarProps> = ({ onSearchClick }) => {
  const [utcTime, setUtcTime] = useState('')
  const [workerHealth, setWorkerHealth] = useState<Record<string, WorkerHealth>>({})

  useEffect(() => {
    const tick = () => {
      const now = new Date()
      setUtcTime(now.toISOString().slice(11, 19) + ' UTC')
    }
    tick()
    const interval = setInterval(tick, 1000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    const fetchHealth = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/agents/health`)
        if (res.ok) {
          const data = await res.json()
          setWorkerHealth(data.sources || {})
        }
      } catch {}
    }
    fetchHealth()
    const interval = setInterval(fetchHealth, 60000)
    return () => clearInterval(interval)
  }, [])

  return (
    <header style={styles.header}>
      <div style={styles.left}>
        <span style={styles.logo}>VIGIL</span>
      </div>
      <div style={styles.center}>
        {AGENT_ORDER.map(domain => {
          const health = workerHealth[domain]
          const status = health?.status || 'offline'
          return (
            <span
              key={domain}
              style={{
                ...styles.healthDot,
                background: statusDotColor(status),
                boxShadow: status === 'active' ? `0 0 6px ${statusDotColor(status)}` : 'none',
              }}
              title={`${domain}: ${status}`}
            />
          )
        })}
      </div>
      <div style={styles.right}>
        <div style={styles.searchWrap} onClick={onSearchClick}>
          <span className="material-symbols-outlined" style={styles.searchIcon}>search</span>
          <input
            type="text"
            placeholder="QUERY..."
            style={styles.searchInput}
            onFocus={(e) => { e.target.blur(); onSearchClick?.() }}
            readOnly
          />
        </div>
        <span style={styles.clock}>{utcTime}</span>
      </div>
      <div style={styles.divider} />
    </header>
  )
}

const styles: Record<string, React.CSSProperties> = {
  header: {
    width: '100%',
    height: 48,
    background: colors.surface,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0 20px',
    position: 'relative',
    flexShrink: 0,
  },
  divider: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 1,
    background: colors.surfaceContainerLow,
  },
  left: {
    display: 'flex',
    alignItems: 'center',
  },
  logo: {
    fontFamily: fonts.headline,
    fontSize: '1.25rem',
    fontWeight: 900,
    color: colors.primary,
    letterSpacing: '-0.02em',
  },
  center: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  },
  healthDot: {
    width: 7,
    height: 7,
    display: 'inline-block',
    transition: 'all 300ms',
  },
  right: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
  },
  searchWrap: {
    display: 'flex',
    alignItems: 'center',
    background: colors.surfaceContainerLowest,
    borderLeft: `1px solid ${colors.primary}33`,
    padding: '4px 10px',
    gap: 6,
    cursor: 'pointer',
  },
  searchIcon: {
    fontSize: 14,
    color: colors.onSurfaceVariant,
  },
  searchInput: {
    background: 'none',
    border: 'none',
    outline: 'none',
    color: colors.onSurface,
    fontFamily: fonts.headline,
    fontSize: '9px',
    letterSpacing: '0.15em',
    textTransform: 'uppercase' as const,
    width: 80,
    cursor: 'pointer',
  },
  clock: {
    fontFamily: fonts.mono,
    fontSize: '11px',
    color: colors.onSurfaceVariant,
    letterSpacing: '0.05em',
  },
}

export default TopBar
