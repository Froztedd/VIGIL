import React from 'react'

const AGENTS = [
  { name: 'FlightAgent', label: 'FLIGHT', color: '#85B7EB', icon: '✈' },
  { name: 'NewsAgent', label: 'NEWS', color: '#F09595', icon: '◆' },
  { name: 'MaritimeAgent', label: 'MARITIME', color: '#9FE1CB', icon: '⚓' },
  { name: 'FinanceAgent', label: 'FINANCE', color: '#FAC775', icon: '$' },
  { name: 'SocialAgent', label: 'SOCIAL', color: '#AFA9EC', icon: '◎' },
]

interface AgentStatusBarProps {
  activeAgents: Set<string>
}

const AgentStatusBar: React.FC<AgentStatusBarProps> = ({ activeAgents }) => {
  return (
    <div style={styles.container}>
      {AGENTS.map(agent => {
        const isActive = activeAgents.has(agent.name)
        return (
          <div key={agent.name} style={{
            ...styles.agentPill,
            opacity: isActive ? 1 : 0.35,
            borderColor: isActive ? agent.color + '44' : '#1a2d4a',
          }}>
            <span style={{
              ...styles.statusDot,
              backgroundColor: isActive ? '#4ADE80' : '#3a4d63',
              boxShadow: isActive ? '0 0 6px #4ADE80' : 'none',
            }} />
            <span style={{ ...styles.icon, color: agent.color }}>{agent.icon}</span>
            <span style={styles.label}>{agent.label}</span>
          </div>
        )
      })}
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    gap: 6,
    padding: '0 8px',
  },
  agentPill: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    padding: '3px 8px',
    borderRadius: 6,
    border: '1px solid',
    background: '#0a1628',
    transition: 'opacity 300ms',
  },
  statusDot: {
    width: 5,
    height: 5,
    borderRadius: '50%',
    transition: 'all 300ms',
  },
  icon: {
    fontSize: 10,
  },
  label: {
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: 8,
    fontWeight: 600,
    letterSpacing: '0.1em',
    color: '#7a8ba3',
  },
}

export default AgentStatusBar
