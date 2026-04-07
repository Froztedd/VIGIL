import React, { useState, useEffect, useRef } from 'react'
import { colors, fonts } from '../../styles/tokens'

const API_BASE = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:8000'

const AGENT_NAMES = ['FlightAgent', 'NewsAgent', 'MaritimeAgent', 'FinanceAgent', 'SocialAgent']
const DOMAIN_KEYS = ['flight', 'news', 'maritime', 'finance', 'social']

interface AgentCred {
  agent_name: string
  credibility_weight: number
  total_signals: number
  confirmed_events: number
}

const CredibilityPanel: React.FC = () => {
  const [agents, setAgents] = useState<Record<string, AgentCred>>({})
  const [trustScore, setTrustScore] = useState(0.82)
  const [autoOverride, setAutoOverride] = useState(true)
  const [purgeStatus, setPurgeStatus] = useState('')
  const debounceRef = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => {
    const fetchAgents = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/agents/credibility`)
        if (res.ok) {
          const data = await res.json()
          setAgents(data)
          const weights = Object.values(data) as AgentCred[]
          if (weights.length > 0) {
            const avg = weights.reduce((s, a) => s + a.credibility_weight, 0) / weights.length
            setTrustScore(avg)
          }
        }
      } catch {}
    }
    fetchAgents()
    const interval = setInterval(fetchAgents, 30000)
    return () => clearInterval(interval)
  }, [])

  const handleSliderChange = (val: number) => {
    setTrustScore(val)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(async () => {
      for (const name of AGENT_NAMES) {
        try {
          await fetch(`${API_BASE}/api/agents/credibility/${name}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ credibility_weight: val }),
          })
        } catch {}
      }
    }, 300)
  }

  const handlePurge = async () => {
    setPurgeStatus('PURGING...')
    try {
      const res = await fetch(`${API_BASE}/api/system/cache-flush`, { method: 'POST' })
      const data = await res.json()
      setPurgeStatus(`PURGED: ${data.keys_deleted} keys`)
      setTimeout(() => setPurgeStatus(''), 3000)
    } catch {
      setPurgeStatus('ERROR: Connection failed')
      setTimeout(() => setPurgeStatus(''), 3000)
    }
  }

  const handleReboot = async () => {
    try {
      await fetch(`${API_BASE}/api/terminal/command`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: 'status' }),
      })
    } catch {}
  }

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span style={styles.headerText}>AGENT_CREDIBILITY</span>
      </div>

      <div style={styles.content}>
        {/* Trust Score */}
        <div style={styles.section}>
          <div style={styles.sectionLabel}>MIN_TRUST_SCORE</div>
          <div style={styles.trustValue}>{trustScore.toFixed(2)}</div>
          <input
            type="range"
            min="0"
            max="100"
            value={trustScore * 100}
            onChange={(e) => handleSliderChange(parseInt(e.target.value) / 100)}
            style={styles.slider}
          />
        </div>

        {/* Auto Override */}
        <div style={styles.section}>
          <div style={styles.overrideRow}>
            <span style={styles.sectionLabel}>AUTO_OVERRIDE</span>
            <button
              style={{
                ...styles.toggle,
                background: autoOverride ? colors.primary : colors.surfaceContainerHighest,
              }}
              onClick={() => setAutoOverride(!autoOverride)}
            >
              <span style={{
                ...styles.toggleDot,
                transform: autoOverride ? 'translateX(14px)' : 'translateX(0)',
              }} />
            </button>
          </div>
          <span style={styles.overrideLabel}>CRITICAL_ONLY</span>
        </div>

        {/* Manual Controls */}
        <div style={styles.section}>
          <div style={styles.sectionLabel}>MANUAL_CONTROLS</div>
          <button style={styles.dangerBtn} onClick={handlePurge}>
            {purgeStatus || 'PURGE_ALL_CACHE'}
          </button>
          <button style={{ ...styles.dangerBtn, marginTop: 6 }} onClick={handleReboot}>
            REBOOT_INSTANCES
          </button>
        </div>

        {/* Sentinel Load — Per-agent credibility bars */}
        <div style={styles.section}>
          <div style={styles.sectionLabel}>SENTINEL_LOAD</div>
          <div style={styles.loadBars}>
            {AGENT_NAMES.map((name, idx) => {
              const agent = agents[name] as AgentCred | undefined
              const weight = agent?.credibility_weight ?? 0.5
              const barPct = Math.max(5, weight * 100)
              const domainColor = (colors.domain as Record<string, string>)[DOMAIN_KEYS[idx]] || colors.primary
              return (
                <div key={name} style={styles.loadBarCol} title={`${name}: ${weight.toFixed(2)}`}>
                  <div style={{
                    ...styles.loadBar,
                    height: `${barPct}%`,
                    background: barPct > 70 ? colors.error : domainColor,
                  }} />
                  <div style={styles.loadBarLabel}>{DOMAIN_KEYS[idx].charAt(0).toUpperCase()}</div>
                </div>
              )
            })}
          </div>
          <div style={styles.scanningRow}>
            <span style={styles.scanDot} />
            <span style={styles.scanText}>SCANNING...</span>
          </div>
        </div>
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    background: colors.surfaceContainerLow,
    overflow: 'hidden',
  },
  header: {
    padding: '14px 16px 10px',
  },
  headerText: {
    fontFamily: fonts.headline,
    fontSize: '0.6875rem',
    fontWeight: 600,
    letterSpacing: '0.15em',
    color: colors.onSurfaceVariant,
  },
  content: {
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
    marginBottom: 6,
  },
  trustValue: {
    fontFamily: fonts.headline,
    fontSize: '2rem',
    fontWeight: 700,
    color: colors.onSurface,
    lineHeight: 1,
    marginBottom: 8,
  },
  slider: {
    width: '100%',
    accentColor: colors.primary,
    height: 4,
  },
  overrideRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  toggle: {
    width: 32,
    height: 18,
    padding: 2,
    border: 'none',
    cursor: 'pointer',
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
  },
  toggleDot: {
    width: 14,
    height: 14,
    background: colors.onSurface,
    transition: 'transform 150ms',
    display: 'block',
  },
  overrideLabel: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    color: colors.onSurfaceVariant,
    letterSpacing: '0.1em',
    opacity: 0.6,
  },
  dangerBtn: {
    width: '100%',
    padding: '8px 0',
    background: colors.surfaceContainerHigh,
    border: `1px solid ${colors.error}33`,
    color: colors.error,
    fontFamily: fonts.headline,
    fontSize: '10px',
    fontWeight: 600,
    letterSpacing: '0.15em',
    textTransform: 'uppercase' as const,
    cursor: 'pointer',
  },
  loadBars: {
    display: 'flex',
    gap: 4,
    height: 60,
    alignItems: 'flex-end',
  },
  loadBarCol: {
    flex: 1,
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  loadBar: {
    width: '100%',
    transition: 'height 300ms',
  },
  loadBarLabel: {
    fontFamily: fonts.headline,
    fontSize: '8px',
    color: colors.outline,
    marginTop: 4,
    letterSpacing: '0.1em',
  },
  scanningRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  scanDot: {
    width: 5,
    height: 5,
    background: colors.primary,
    animation: 'pulse 1.5s infinite',
  },
  scanText: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    letterSpacing: '0.15em',
    color: colors.primary,
    animation: 'pulse 1.5s infinite',
  },
}

export default CredibilityPanel
