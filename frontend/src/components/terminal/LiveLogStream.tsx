import React, { useState, useEffect, useRef } from 'react'
import { colors, fonts } from '../../styles/tokens'
import { SystemLog } from '../../types/vigil'

const API_BASE = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:8000'

interface LogEntry {
  id: string
  timestamp: string
  source: string
  level: 'info' | 'warning' | 'alert' | 'system'
  message: string
}

const LEVEL_COLORS: Record<string, string> = {
  info: colors.secondary,
  warning: colors.social,
  alert: colors.error,
  system: colors.onSurfaceVariant,
}

interface LiveLogStreamProps {
  systemLogs?: SystemLog[]
}

/** Make raw backend log messages human-readable */
function humanizeLogMessage(msg: string): string {
  // Strip AGENT[X] :: prefix patterns
  let m = msg.replace(/^AGENT\[\w+\]\s*::\s*/i, '')
  // Strip [ALERT] :: prefix
  m = m.replace(/^\[ALERT\]\s*::\s*/i, '')
  // "Processed signal abc123... severity=1.5" → "Processed signal (severity: 1.5)"
  m = m.replace(/Processed signal \w+\.{3}\s*severity=(\d+\.?\d*)/i, (_, sev) => {
    const s = parseFloat(sev)
    const label = s >= 7 ? 'high' : s >= 4 ? 'moderate' : 'low'
    return `Processed signal (severity: ${label}, ${sev})`
  })
  // "unusual_clustering at 60.84,3.58" → "Unusual vessel clustering near 60.8°N, 3.6°E"
  m = m.replace(/unusual_clustering at ([-\d.]+),([-\d.]+)/i, (_, lat, lon) => {
    const la = parseFloat(lat)
    const lo = parseFloat(lon)
    const latS = la >= 0 ? `${la.toFixed(1)}°N` : `${Math.abs(la).toFixed(1)}°S`
    const lonS = lo >= 0 ? `${lo.toFixed(1)}°E` : `${Math.abs(lo).toFixed(1)}°W`
    return `Unusual vessel clustering near ${latS}, ${lonS}`
  })
  // "Maritime anomaly:" → "Maritime:"
  m = m.replace(/^Maritime anomaly:\s*/i, 'Maritime: ')
  // Clean up INGESTING prefix
  m = m.replace(/^INGESTING\s+/i, 'Ingesting ')
  return m
}

const LiveLogStream: React.FC<LiveLogStreamProps> = ({ systemLogs }) => {
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [commandInput, setCommandInput] = useState('')
  const [commandLoading, setCommandLoading] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  // Append real system logs as they arrive
  useEffect(() => {
    if (!systemLogs || systemLogs.length === 0) return
    const latest = systemLogs[systemLogs.length - 1]
    setLogs(prev => {
      // Check if already added (by timestamp + message)
      const exists = prev.some(l =>
        l.timestamp === latest.timestamp && l.message === latest.message
      )
      if (exists) return prev
      const entry: LogEntry = {
        id: Date.now().toString(),
        timestamp: latest.timestamp,
        source: latest.source,
        level: latest.level,
        message: latest.message,
      }
      return [...prev, entry].slice(-200)
    })
  }, [systemLogs])

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [logs])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!commandInput.trim() || commandLoading) return

    const cmd = commandInput.trim()
    setCommandInput('')

    // Add user command to log
    const userLog: LogEntry = {
      id: Date.now().toString(),
      timestamp: new Date().toISOString().slice(11, 19),
      source: 'USER',
      level: 'system',
      message: `> ${cmd}`,
    }
    setLogs(prev => [...prev, userLog])
    setCommandLoading(true)

    try {
      const res = await fetch(`${API_BASE}/api/terminal/command`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: cmd }),
      })
      if (res.ok) {
        const data = await res.json()
        const responseLines = (data.output || 'No output').split('\n')
        const responseLogs: LogEntry[] = responseLines.map((line: string, idx: number) => ({
          id: `${Date.now()}_${idx}`,
          timestamp: new Date().toISOString().slice(11, 19),
          source: 'VIGIL',
          level: 'system' as const,
          message: line,
        }))
        setLogs(prev => [...prev, ...responseLogs])
      } else {
        throw new Error('API error')
      }
    } catch {
      const errorLog: LogEntry = {
        id: `${Date.now()}_err`,
        timestamp: new Date().toISOString().slice(11, 19),
        source: 'SYSTEM',
        level: 'alert',
        message: `Command failed. Backend may be unavailable. Type 'help' for commands.`,
      }
      setLogs(prev => [...prev, errorLog])
    }
    setCommandLoading(false)
  }

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span style={styles.headerTitle}>Live Activity</span>
        <div style={styles.headerMeta}>
          <span style={styles.encoding}>ENCODING: UTF-8</span>
          <span style={styles.ingestionDot} />
          <span style={styles.ingestionText}>INGESTION_ACTIVE</span>
        </div>
      </div>

      <div ref={scrollRef} style={styles.logArea}>
        {logs.length === 0 && (
          <div style={{ padding: '24px 16px', color: colors.outline, fontFamily: fonts.body, fontSize: 13 }}>
            Waiting for signals... Logs will appear here as agents process data.
          </div>
        )}
        {logs.map(log => (
          <div key={log.id} style={styles.logLine}>
            <span style={styles.logTimestamp}>[{log.timestamp}]</span>
            <span style={styles.logSep}> </span>
            <span style={{ ...styles.logSource, color: LEVEL_COLORS[log.level] || colors.onSurfaceVariant }}>
              {log.source}
            </span>
            <span style={styles.logSep}> — </span>
            <span style={{ ...styles.logMessage, color: LEVEL_COLORS[log.level] || colors.onSurfaceVariant }}>
              {humanizeLogMessage(log.message)}
            </span>
          </div>
        ))}
      </div>

      <form onSubmit={handleSubmit} style={styles.inputArea}>
        <span style={styles.inputPrompt}>{'>'}</span>
        <input
          type="text"
          value={commandInput}
          onChange={(e) => setCommandInput(e.target.value)}
          placeholder="Type a command... (type 'help' for options)"
          style={styles.input}
          disabled={commandLoading}
        />
      </form>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    background: colors.surfaceContainerLowest,
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '12px 16px 8px',
    background: colors.surfaceContainer,
  },
  headerTitle: {
    fontFamily: fonts.headline,
    fontSize: '0.6875rem',
    fontWeight: 600,
    letterSpacing: '0.15em',
    color: colors.onSurfaceVariant,
  },
  headerMeta: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  encoding: {
    fontFamily: fonts.mono,
    fontSize: '9px',
    color: colors.outline,
    letterSpacing: '0.05em',
  },
  ingestionDot: {
    width: 5,
    height: 5,
    background: colors.secondary,
    animation: 'pulse 2s infinite',
  },
  ingestionText: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    fontWeight: 600,
    letterSpacing: '0.1em',
    color: colors.secondary,
  },
  logArea: {
    flex: 1,
    overflowY: 'auto',
    padding: '8px 16px',
    fontFamily: fonts.mono,
  },
  logLine: {
    fontSize: '11px',
    lineHeight: 1.8,
    whiteSpace: 'pre-wrap' as const,
  },
  logTimestamp: {
    color: colors.outline,
  },
  logSource: {
    fontFamily: fonts.headline,
    fontSize: '10px',
    fontWeight: 600,
    flexShrink: 0,
  },
  logSep: {
    color: colors.outlineVariant,
  },
  logMessage: {},
  inputArea: {
    display: 'flex',
    alignItems: 'center',
    background: colors.surfaceContainerLowest,
    borderTop: `1px solid ${colors.outlineVariant}26`,
    padding: '8px 16px',
  },
  inputPrompt: {
    fontFamily: fonts.mono,
    fontSize: '12px',
    fontWeight: 700,
    color: colors.primary,
    marginRight: 8,
  },
  input: {
    flex: 1,
    background: 'none',
    border: 'none',
    outline: 'none',
    color: colors.onSurface,
    fontFamily: fonts.mono,
    fontSize: '11px',
    letterSpacing: '0.03em',
  },
}

export default LiveLogStream
