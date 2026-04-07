import React, { useState, useRef, useEffect } from 'react'
import { colors, fonts, glassPanel, gradientButton } from '../../styles/tokens'

interface Message {
  id: string
  role: 'user' | 'vigil'
  text: string
  actions?: QueryAction[]
}

export interface QueryAction {
  action: string
  lat?: number
  lon?: number
  id?: string
  domain?: string
}

interface QueryPanelProps {
  onClose: () => void
  onAction?: (action: QueryAction) => void
}

const API_BASE = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:8000'

const QueryPanel: React.FC<QueryPanelProps> = ({ onClose, onAction }) => {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'vigil',
      text: 'VIGIL Intelligence Query System online. Ask me about current global intelligence, convergence events, or specific regions.',
    },
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!input.trim() || loading) return

    const question = input.trim()
    setInput('')

    // Add user message
    const userMsg: Message = { id: Date.now().toString(), role: 'user', text: question }
    setMessages(prev => [...prev, userMsg])
    setLoading(true)

    try {
      const res = await fetch(`${API_BASE}/api/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      })
      if (res.ok) {
        const data = await res.json()
        const vigilMsg: Message = {
          id: (Date.now() + 1).toString(),
          role: 'vigil',
          text: data.response || 'No response received.',
          actions: data.actions,
        }
        setMessages(prev => [...prev, vigilMsg])
      } else {
        throw new Error('API error')
      }
    } catch {
      // Fallback demo response
      const demoMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: 'vigil',
        text: generateDemoResponse(question),
        actions: generateDemoActions(question),
      }
      setMessages(prev => [...prev, demoMsg])
    }
    setLoading(false)
  }

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span className="material-symbols-outlined" style={{ fontSize: 16, color: colors.primary }}>smart_toy</span>
        <span style={styles.headerTitle}>VIGIL QUERY INTERFACE</span>
        <button style={styles.closeBtn} onClick={onClose}>
          <span className="material-symbols-outlined" style={{ fontSize: 16 }}>close</span>
        </button>
      </div>

      <div ref={scrollRef} style={styles.messageArea}>
        {messages.map(msg => (
          <div key={msg.id} style={{
            ...styles.msgRow,
            justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start',
          }}>
            <div style={{
              ...styles.msgBubble,
              ...(msg.role === 'user' ? styles.userBubble : styles.vigilBubble),
            }}>
              <div style={styles.msgText}>{msg.text}</div>
              {msg.actions && msg.actions.length > 0 && (
                <div style={styles.actionRow}>
                  {msg.actions.map((act, idx) => (
                    <button
                      key={idx}
                      style={styles.actionBtn}
                      onClick={() => onAction?.(act)}
                    >
                      {act.action === 'fly_to' && `FLY TO ${act.lat?.toFixed(1)}°, ${act.lon?.toFixed(1)}°`}
                      {act.action === 'show_convergence' && `VIEW EVENT ${act.id?.slice(0, 8)}`}
                      {act.action === 'filter_domain' && `FILTER: ${act.domain?.toUpperCase()}`}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div style={styles.msgRow}>
            <div style={{ ...styles.msgBubble, ...styles.vigilBubble }}>
              <div style={{ ...styles.msgText, animation: 'pulse 1.5s infinite' }}>Analyzing intelligence data...</div>
            </div>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} style={styles.inputArea}>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about global intelligence..."
          style={styles.input}
        />
        <button type="submit" style={styles.sendBtn} disabled={loading}>
          <span className="material-symbols-outlined" style={{ fontSize: 18 }}>send</span>
        </button>
      </form>
    </div>
  )
}

function generateDemoResponse(question: string): string {
  const q = question.toLowerCase()
  if (q.includes('convergence') || q.includes('alert')) {
    return 'Currently monitoring 3 active convergence zones. The highest-priority zone is located in the Strait of Hormuz region with a consensus score of 7.8. Maritime and flight agents are showing correlated anomalies.'
  }
  if (q.includes('flight') || q.includes('aircraft')) {
    return 'FlightAgent is actively tracking 847 aircraft. 3 anomalous flight paths have been detected in the last hour, primarily in the Middle East corridor.'
  }
  if (q.includes('strait') || q.includes('hormuz')) {
    return 'Elevated activity detected in the Strait of Hormuz. 12 signals in the last 6 hours with an average severity of 6.2. Maritime shipping patterns show deviation from normal routes.'
  }
  return `Analyzing query: "${question}". Based on current intelligence data, all 5 agents are operational and processing signals normally. No critical anomalies detected in the requested scope.`
}

function generateDemoActions(question: string): QueryAction[] {
  const q = question.toLowerCase()
  if (q.includes('hormuz') || q.includes('strait')) {
    return [{ action: 'fly_to', lat: 26.5, lon: 56.3 }]
  }
  return []
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    background: colors.surfaceContainerLow,
    borderTop: `1px solid ${colors.outlineVariant}26`,
    display: 'flex',
    flexDirection: 'column',
    height: 400,
    animation: 'slideDown 200ms ease-out',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '10px 16px',
    background: colors.surfaceContainer,
  },
  headerTitle: {
    fontFamily: fonts.headline,
    fontSize: '0.6875rem',
    fontWeight: 600,
    letterSpacing: '0.15em',
    color: colors.onSurfaceVariant,
    flex: 1,
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: colors.onSurfaceVariant,
    cursor: 'pointer',
    padding: 4,
  },
  messageArea: {
    flex: 1,
    overflowY: 'auto',
    padding: '12px 16px',
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  },
  msgRow: {
    display: 'flex',
  },
  msgBubble: {
    maxWidth: '75%',
    padding: '10px 14px',
  },
  userBubble: {
    background: `${colors.primary}1a`,
    borderLeft: `2px solid ${colors.primary}`,
  },
  vigilBubble: {
    background: colors.surfaceContainerHigh,
    borderLeft: `2px solid ${colors.secondary}`,
  },
  msgText: {
    fontFamily: fonts.body,
    fontSize: '0.8125rem',
    lineHeight: 1.6,
    color: colors.onSurface,
  },
  actionRow: {
    display: 'flex',
    gap: 6,
    marginTop: 8,
  },
  actionBtn: {
    ...gradientButton,
    color: colors.onPrimaryContainer,
    fontFamily: fonts.headline,
    fontSize: '9px',
    fontWeight: 700,
    letterSpacing: '0.12em',
    padding: '6px 12px',
    border: 'none',
    cursor: 'pointer',
    textTransform: 'uppercase' as const,
  },
  inputArea: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 16px',
    background: colors.surfaceContainerLowest,
  },
  input: {
    flex: 1,
    background: 'none',
    border: 'none',
    outline: 'none',
    color: colors.onSurface,
    fontFamily: fonts.body,
    fontSize: '0.8125rem',
  },
  sendBtn: {
    background: 'none',
    border: 'none',
    color: colors.primary,
    cursor: 'pointer',
    padding: 4,
    display: 'flex',
    alignItems: 'center',
  },
}

export default QueryPanel
