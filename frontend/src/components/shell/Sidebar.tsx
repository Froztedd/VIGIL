import React, { useState, useEffect } from 'react'
import { colors, fonts } from '../../styles/tokens'
import { WorkerHealth } from '../../types/vigil'

const API_BASE = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:8000'

type SidebarItem = 'intelligence' | 'history' | 'system'

interface SidebarProps {
  activeItem: SidebarItem
  onItemChange: (item: SidebarItem) => void
}

const NAV_ITEMS: { id: SidebarItem; label: string; icon: string }[] = [
  { id: 'intelligence', label: 'Intelligence', icon: 'radar' },
  { id: 'history', label: 'History', icon: 'history' },
  { id: 'system', label: 'System', icon: 'terminal' },
]

const STREAM_ORDER = ['flight', 'maritime', 'news', 'finance', 'social']
const STREAM_LABELS: Record<string, string> = {
  flight: 'FLIGHT',
  maritime: 'MARITIME',
  news: 'NEWS',
  finance: 'FINANCE',
  social: 'SOCIAL',
}

function statusDotColor(status: string): string {
  if (status === 'active') return colors.secondary
  if (status === 'throttled') return colors.social
  if (status === 'market_closed') return colors.outline
  return `${colors.outline}66`
}

function statusText(health: WorkerHealth | undefined): string {
  if (!health) return 'offline'
  const { status, last_signal_count } = health
  if (status === 'active') return `active · ${last_signal_count} signals`
  if (status === 'throttled') return 'throttled · rate limited'
  if (status === 'market_closed') return 'market closed'
  if (status === 'error') return `error · ${health.last_error?.slice(0, 20) || 'unknown'}`
  return 'offline'
}

const Sidebar: React.FC<SidebarProps> = ({ activeItem, onItemChange }) => {
  const [workerHealth, setWorkerHealth] = useState<Record<string, WorkerHealth>>({})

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
    <aside style={styles.sidebar}>
      {/* Sentinel Identity */}
      <div style={styles.avatarSection}>
        <div style={styles.avatarBox}>
          <span className="material-symbols-outlined" style={styles.avatarIcon}>security</span>
        </div>
        <div>
          <div style={styles.sentinelName}>SENTINEL-01</div>
          <div style={styles.statusRow}>
            <span style={styles.statusDot} />
            <span style={styles.statusText}>STATUS: ACTIVE</span>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav style={styles.nav}>
        {NAV_ITEMS.map(item => {
          const isActive = activeItem === item.id
          return (
            <button
              key={item.id}
              style={{
                ...styles.navItem,
                ...(isActive ? styles.navItemActive : styles.navItemInactive),
              }}
              onClick={() => onItemChange(item.id)}
            >
              <span
                className="material-symbols-outlined"
                style={{
                  fontSize: 20,
                  color: isActive ? colors.primary : undefined,
                }}
              >
                {item.icon}
              </span>
              <span>{item.label}</span>
            </button>
          )
        })}
      </nav>

      {/* Intelligence Streams — Agent Health */}
      <div style={styles.streamsSection}>
        <div style={styles.streamsSectionLabel}>INTELLIGENCE STREAMS</div>
        {STREAM_ORDER.map(domain => {
          const health = workerHealth[domain]
          const status = health?.status || 'offline'
          const isActive = status === 'active' || status === 'market_closed'
          const isThrottled = status === 'throttled'
          return (
            <div key={domain} style={styles.streamRow}>
              <span style={{
                ...styles.streamDot,
                background: statusDotColor(status),
                boxShadow: isActive ? `0 0 4px ${statusDotColor(status)}` : 'none',
              }}>
                {isActive || isThrottled ? '●' : '○'}
              </span>
              <span style={styles.streamName}>{STREAM_LABELS[domain]}</span>
              <span style={{
                ...styles.streamStatus,
                color: statusDotColor(status),
              }}>
                {statusText(health)}
              </span>
            </div>
          )
        })}
      </div>

      {/* Bottom Section */}
      <div style={styles.bottom}>
        <button style={styles.bottomLink}>
          <span className="material-symbols-outlined" style={{ fontSize: 16 }}>help</span>
          <span>Support</span>
        </button>
        <button style={styles.bottomLink}>
          <span className="material-symbols-outlined" style={{ fontSize: 16 }}>settings_input_component</span>
          <span>Diagnostics</span>
        </button>
      </div>
    </aside>
  )
}

const styles: Record<string, React.CSSProperties> = {
  sidebar: {
    width: 240,
    minWidth: 240,
    height: '100%',
    background: colors.surfaceContainerLow,
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
  },
  avatarSection: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '20px 16px',
  },
  avatarBox: {
    width: 36,
    height: 36,
    background: colors.surfaceContainerHighest,
    border: `1px solid ${colors.primary}33`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  avatarIcon: {
    fontSize: 18,
    color: colors.primary,
  },
  sentinelName: {
    fontFamily: fonts.headline,
    fontSize: '0.75rem',
    fontWeight: 700,
    color: colors.primary,
    letterSpacing: '0.05em',
  },
  statusRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  statusDot: {
    width: 6,
    height: 6,
    background: colors.secondary,
    display: 'inline-block',
  },
  statusText: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    color: colors.onSurface,
    opacity: 0.5,
    letterSpacing: '0.12em',
    textTransform: 'uppercase' as const,
  },
  nav: {
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    padding: '0 8px',
  },
  navItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '10px 12px',
    border: 'none',
    cursor: 'pointer',
    fontFamily: fonts.body,
    fontSize: '0.8125rem',
    fontWeight: 500,
    transition: 'all 150ms',
    textAlign: 'left' as const,
    width: '100%',
  },
  navItemActive: {
    background: colors.surfaceContainerHighest,
    color: colors.primary,
    borderLeft: `4px solid ${colors.primary}`,
    paddingLeft: 8,
  },
  navItemInactive: {
    background: 'transparent',
    color: `${colors.onSurface}80`,
    borderLeft: '4px solid transparent',
    paddingLeft: 8,
  },
  streamsSection: {
    padding: '16px 16px 8px',
    marginTop: 8,
  },
  streamsSectionLabel: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    fontWeight: 600,
    letterSpacing: '0.15em',
    color: colors.outline,
    marginBottom: 10,
  },
  streamRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '5px 0',
  },
  streamDot: {
    fontSize: '10px',
    width: 12,
    textAlign: 'center' as const,
  },
  streamName: {
    fontFamily: fonts.headline,
    fontSize: '10px',
    fontWeight: 600,
    letterSpacing: '0.1em',
    color: colors.onSurface,
    minWidth: 65,
  },
  streamStatus: {
    fontFamily: fonts.mono,
    fontSize: '9px',
    flex: 1,
    overflow: 'hidden' as const,
    textOverflow: 'ellipsis' as const,
    whiteSpace: 'nowrap' as const,
  },
  bottom: {
    marginTop: 'auto',
    padding: '16px 16px',
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  },
  bottomLink: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    background: 'none',
    border: 'none',
    color: colors.onSurface,
    opacity: 0.5,
    cursor: 'pointer',
    fontFamily: fonts.headline,
    fontSize: '0.75rem',
    letterSpacing: '0.05em',
    padding: '4px 0',
  },
}

export default Sidebar
