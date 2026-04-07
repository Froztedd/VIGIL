import React, { useMemo } from 'react'
import { AgentRun, ConvergenceEvent } from '../types/vigil'
import AgentStatusBar from './AgentStatusBar'

interface MetricsBarProps {
  agentRuns: AgentRun[]
  convergenceEvents: ConvergenceEvent[]
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime()
  const secs = Math.floor(diff / 1000)
  if (secs < 5) return 'just now'
  if (secs < 60) return `${secs}s ago`
  const mins = Math.floor(secs / 60)
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  return `${hours}h ago`
}

const MetricsBar: React.FC<MetricsBarProps> = ({ agentRuns, convergenceEvents }) => {
  const activeAgents = useMemo(() => {
    const agents = new Set<string>()
    const cutoff = Date.now() - 3600000 // 1 hour
    agentRuns.forEach(r => {
      if (new Date(r.created_at).getTime() > cutoff) {
        agents.add(r.agent_name)
      }
    })
    return agents
  }, [agentRuns])

  const activeConvergences = convergenceEvents.length
  const lastEvent = agentRuns.length > 0 ? timeAgo(agentRuns[0].created_at) : '—'

  const metrics = [
    { label: 'AGENTS ONLINE', value: activeAgents.size.toString(), color: '#4ADE80' },
    { label: 'SIGNALS (24H)', value: agentRuns.length.toString(), color: '#85B7EB' },
    { label: 'CONVERGENCE ZONES', value: activeConvergences.toString(), color: '#FAC775' },
    { label: 'LAST EVENT', value: lastEvent, color: '#8fa3b8' },
  ]

  return (
    <div style={styles.container}>
      <div style={styles.left}>
        <div style={styles.logo}>
          <span style={styles.logoIcon}>◉</span>
          <span style={styles.logoText}>VIGIL</span>
          <span style={styles.logoSub}>INTELLIGENCE</span>
        </div>
        <AgentStatusBar activeAgents={activeAgents} />
      </div>

      <div style={styles.metrics}>
        {metrics.map(m => (
          <div key={m.label} style={styles.metricTile}>
            <div style={{ ...styles.metricValue, color: m.color }}>{m.value}</div>
            <div style={styles.metricLabel}>{m.label}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 52,
    background: 'linear-gradient(180deg, rgba(5,14,26,0.95), rgba(5,14,26,0.7))',
    backdropFilter: 'blur(12px)',
    borderBottom: '1px solid #0f1f3522',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0 16px',
    zIndex: 50,
  },
  left: {
    display: 'flex',
    alignItems: 'center',
    gap: 16,
  },
  logo: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  logoIcon: {
    color: '#FAC775',
    fontSize: 16,
  },
  logoText: {
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: 14,
    fontWeight: 700,
    letterSpacing: '0.2em',
    color: '#e0e8f0',
  },
  logoSub: {
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: 8,
    fontWeight: 400,
    letterSpacing: '0.15em',
    color: '#4a5d73',
    marginLeft: 2,
  },
  metrics: {
    display: 'flex',
    gap: 24,
  },
  metricTile: {
    textAlign: 'center' as const,
  },
  metricValue: {
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: 15,
    fontWeight: 700,
    lineHeight: 1.2,
  },
  metricLabel: {
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: 7,
    fontWeight: 500,
    letterSpacing: '0.12em',
    color: '#4a5d73',
  },
}

export default MetricsBar
