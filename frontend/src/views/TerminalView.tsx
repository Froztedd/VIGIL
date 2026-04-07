import React from 'react'
import { colors } from '../styles/tokens'
import { SystemLog } from '../types/vigil'
import AgentStatusPanel from '../components/terminal/AgentStatusPanel'
import LiveLogStream from '../components/terminal/LiveLogStream'
import CredibilityPanel from '../components/terminal/CredibilityPanel'

interface TerminalViewProps {
  systemLogs: SystemLog[]
}

const TerminalView: React.FC<TerminalViewProps> = ({ systemLogs }) => {
  return (
    <div style={styles.container}>
      <div style={styles.leftCol}>
        <AgentStatusPanel />
      </div>
      <div style={styles.centerCol}>
        <LiveLogStream systemLogs={systemLogs} />
      </div>
      <div style={styles.rightCol}>
        <CredibilityPanel />
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    flex: 1,
    display: 'grid',
    gridTemplateColumns: '320px 1fr 320px',
    gap: 4,
    padding: 4,
    background: colors.surface,
    overflow: 'hidden',
  },
  leftCol: { overflow: 'hidden' },
  centerCol: { overflow: 'hidden' },
  rightCol: { overflow: 'hidden' },
}

export default TerminalView
