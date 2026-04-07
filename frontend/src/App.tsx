import { useState, useCallback, useEffect } from 'react'
import TopBar from './components/shell/TopBar'
import Sidebar from './components/shell/Sidebar'
import StatusBar from './components/shell/StatusBar'
import QueryPanel from './components/query/QueryPanel'
import type { QueryAction } from './components/query/QueryPanel'
import Globe from './components/Globe'
import GlobeErrorBoundary from './components/GlobeErrorBoundary'
import GroupedSignalFeed from './components/GroupedSignalFeed'
import RegionIntelPanel from './components/RegionIntelPanel'
import ArchiveView from './views/ArchiveView'
import TerminalView from './views/TerminalView'
import { useVIGILSocket } from './hooks/useVIGILSocket'
import { AgentRun, ConvergenceEvent, SystemLog } from './types/vigil'
import { colors } from './styles/tokens'

type SidebarItem = 'intelligence' | 'history' | 'system'

const API_BASE = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:8000'

export default function App() {
  const [activeSidebar, setActiveSidebar] = useState<SidebarItem>('intelligence')
  const [agentRuns, setAgentRuns] = useState<AgentRun[]>([])
  const [convergenceEvents, setConvergenceEvents] = useState<ConvergenceEvent[]>([])
  const [queryPanelOpen, setQueryPanelOpen] = useState(false)
  const [systemLogs, setSystemLogs] = useState<SystemLog[]>([])
  const [regionIntel, setRegionIntel] = useState<{ lat: number; lon: number } | null>(null)

  const onAgentRun = useCallback((run: AgentRun) => {
    setAgentRuns(prev => [run, ...prev].slice(0, 200))
  }, [])

  const onConvergence = useCallback((event: ConvergenceEvent) => {
    setConvergenceEvents(prev => [event, ...prev].slice(0, 50))
  }, [])

  const onSystemLog = useCallback((log: SystemLog) => {
    setSystemLogs(prev => [...prev, log].slice(-200))
  }, [])

  useVIGILSocket({ onAgentRun, onConvergence, onSystemLog })

  useEffect(() => {
    const loadInitial = async () => {
      try {
        const [signalsRes, convRes] = await Promise.all([
          fetch(`${API_BASE}/api/signals/recent?limit=50`).catch(() => null),
          fetch(`${API_BASE}/api/convergence/recent?limit=20`).catch(() => null),
        ])
        if (signalsRes?.ok) {
          const signals = await signalsRes.json()
          setAgentRuns(signals)
        }
        if (convRes?.ok) {
          const conv = await convRes.json()
          setConvergenceEvents(conv)
        }
      } catch {
        console.log('[VIGIL] Backend not available, running in demo mode')
      }
    }
    loadInitial()
  }, [])

  // Keyboard shortcut: / opens query panel
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/' && !e.ctrlKey && !e.metaKey) {
        const target = e.target as HTMLElement
        if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return
        e.preventDefault()
        setQueryPanelOpen(true)
      }
      if (e.key === 'Escape') {
        setQueryPanelOpen(false)
        setRegionIntel(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const onRegionDrillDown = useCallback((lat: number, lon: number) => {
    setRegionIntel({ lat, lon })
    setActiveSidebar('intelligence')
  }, [])

  const handleQueryAction = useCallback((action: QueryAction) => {
    if (action.action === 'fly_to' && action.lat != null && action.lon != null) {
      setRegionIntel({ lat: action.lat, lon: action.lon })
      setActiveSidebar('intelligence')
      setQueryPanelOpen(false)
    }
  }, [])

  const showIntelligence = activeSidebar === 'intelligence'
  const showHistory = activeSidebar === 'history'
  const showSystem = activeSidebar === 'system'

  return (
    <div style={styles.app}>
      <TopBar onSearchClick={() => setQueryPanelOpen(true)} />
      <div style={styles.body}>
        <Sidebar activeItem={activeSidebar} onItemChange={setActiveSidebar} />
        <div style={styles.main}>
          {queryPanelOpen && (
            <QueryPanel
              onClose={() => setQueryPanelOpen(false)}
              onAction={handleQueryAction}
            />
          )}
          <div style={styles.viewArea}>
            {/* Globe is always mounted — hidden via CSS when other views active */}
            <div style={{
              ...styles.viewLayer,
              display: showIntelligence ? 'flex' : 'none',
            }}>
              <GroupedSignalFeed
                agentRuns={agentRuns}
                onRegionClick={onRegionDrillDown}
              />
              <div style={styles.globeArea}>
                <GlobeErrorBoundary>
                  <Globe
                    agentRuns={agentRuns}
                    convergenceEvents={convergenceEvents}
                    onConvergenceClick={() => {}}
                    onRegionDrillDown={onRegionDrillDown}
                  />
                </GlobeErrorBoundary>
              </div>
              {regionIntel && (
                <RegionIntelPanel
                  lat={regionIntel.lat}
                  lon={regionIntel.lon}
                  onClose={() => setRegionIntel(null)}
                  nearbySignals={agentRuns.filter(r => {
                    const dLat = (r.lat - regionIntel.lat) * Math.PI / 180
                    const dLon = (r.lon - regionIntel.lon) * Math.PI / 180
                    const a = Math.sin(dLat / 2) ** 2 +
                      Math.cos(regionIntel.lat * Math.PI / 180) * Math.cos(r.lat * Math.PI / 180) *
                      Math.sin(dLon / 2) ** 2
                    const dist = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
                    return dist <= 500
                  })}
                />
              )}
            </div>

            {showHistory && (
              <ArchiveView convergenceEvents={convergenceEvents} />
            )}
            {showSystem && <TerminalView systemLogs={systemLogs} />}
          </div>
        </div>
      </div>
      <StatusBar />
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  app: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    background: colors.surface,
    color: colors.onSurface,
    overflow: 'hidden',
  },
  body: {
    display: 'flex',
    flex: 1,
    overflow: 'hidden',
  },
  main: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    overflow: 'hidden',
  },
  viewArea: {
    flex: 1,
    display: 'flex',
    overflow: 'hidden',
    position: 'relative',
  },
  viewLayer: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
  },
  globeArea: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
  },
}
