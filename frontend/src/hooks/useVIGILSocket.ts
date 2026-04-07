import { useEffect, useRef, useCallback } from 'react'
import { AgentRun, ConvergenceEvent, SystemLog } from '../types/vigil'

const WS_URL = (import.meta as any).env?.VITE_BACKEND_WS_URL || 'ws://localhost:8000/ws'
const BASE_DELAY = 1000
const MAX_DELAY = 30000

interface SocketHandlers {
  onAgentRun: (run: AgentRun) => void
  onConvergence: (event: ConvergenceEvent) => void
  onSystemLog?: (log: SystemLog) => void
}

export function useVIGILSocket({ onAgentRun, onConvergence, onSystemLog }: SocketHandlers) {
  const ws = useRef<WebSocket | null>(null)
  const reconnectTimer = useRef<ReturnType<typeof setTimeout>>()
  const attemptRef = useRef(0)
  const intentionallyClosing = useRef(false)
  const handlersRef = useRef({ onAgentRun, onConvergence, onSystemLog })
  handlersRef.current = { onAgentRun, onConvergence, onSystemLog }

  useEffect(() => {
    let stopped = false

    function getBackoffDelay(): number {
      const attempt = attemptRef.current
      const delay = Math.min(MAX_DELAY, BASE_DELAY * Math.pow(2, Math.min(attempt, 5)))
      const jitter = Math.random() * 1000
      return delay + jitter
    }

    function connect() {
      if (stopped) return
      try {
        intentionallyClosing.current = false
        const socket = new WebSocket(WS_URL)
        ws.current = socket

        socket.onopen = () => {
          console.log('[VIGIL] WebSocket connected')
          attemptRef.current = 0 // Reset backoff on successful connection
        }

        socket.onmessage = (e) => {
          try {
            const msg = JSON.parse(e.data)
            if (msg.type === 'agent_run') {
              handlersRef.current.onAgentRun(msg)
            } else if (msg.type === 'convergence') {
              handlersRef.current.onConvergence(msg)
            } else if (msg.type === 'system_log') {
              handlersRef.current.onSystemLog?.(msg)
            }
          } catch (err) {
            console.warn('[VIGIL] Failed to parse WS message:', err)
          }
        }

        socket.onclose = () => {
          if (!stopped && !intentionallyClosing.current) {
            attemptRef.current += 1
            const delay = getBackoffDelay()
            console.log(`[VIGIL] WebSocket disconnected, reconnecting in ${Math.round(delay / 1000)}s (attempt ${attemptRef.current})`)
            reconnectTimer.current = setTimeout(connect, delay)
          }
        }

        socket.onerror = () => {}
      } catch (err) {
        console.error('[VIGIL] WebSocket connection error:', err)
        if (!stopped) {
          attemptRef.current += 1
          const delay = getBackoffDelay()
          reconnectTimer.current = setTimeout(connect, delay)
        }
      }
    }

    connect()
    return () => {
      stopped = true
      clearTimeout(reconnectTimer.current)
      const current = ws.current
      if (!current) return
      intentionallyClosing.current = true
      // Avoid dev-only warning: closing a socket in CONNECTING state can emit
      // "WebSocket is closed before the connection is established" in StrictMode.
      if (current.readyState === WebSocket.OPEN) {
        current.close(1000, 'component_unmount')
      }
      current.onopen = null
      current.onmessage = null
      current.onclose = null
      current.onerror = null
    }
  }, [])
}
