import React, { useState, useMemo, useEffect, useCallback } from 'react'
import { colors } from '../styles/tokens'
import { ConvergenceEvent } from '../types/vigil'
import ArchiveFilters from '../components/archive/ArchiveFilters'
import ConvergenceLog from '../components/archive/ConvergenceLog'
import TimelineReplay from '../components/archive/TimelineReplay'

const API_BASE = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:8000'

interface ArchiveViewProps {
  convergenceEvents: ConvergenceEvent[]
}

const ArchiveView: React.FC<ArchiveViewProps> = ({ convergenceEvents }) => {
  const [activeDomains, setActiveDomains] = useState<Set<string>>(
    new Set(['flight', 'news', 'maritime', 'finance'])
  )
  const [severityFilter, setSeverityFilter] = useState<Set<string>>(
    new Set(['critical', 'high', 'moderate'])
  )
  const [dateRange, setDateRange] = useState({ start: '', end: '' })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [searchResults, setSearchResults] = useState<ConvergenceEvent[] | null>(null)
  const [timelineEvent, setTimelineEvent] = useState<ConvergenceEvent | null>(null)

  const toggleDomain = (d: string) => {
    setActiveDomains(prev => {
      const next = new Set(prev)
      if (next.has(d)) next.delete(d); else next.add(d)
      return next
    })
  }

  const toggleSeverity = (s: string) => {
    setSeverityFilter(prev => {
      const next = new Set(prev)
      if (next.has(s)) next.delete(s); else next.add(s)
      return next
    })
  }

  const handleDateChange = (field: 'start' | 'end', value: string) => {
    setDateRange(prev => ({ ...prev, [field]: value }))
  }

  // Map severity filter names to min_severity values
  const getMinSeverity = (): number | undefined => {
    if (severityFilter.has('moderate')) return 4
    if (severityFilter.has('high')) return 6
    if (severityFilter.has('critical')) return 8
    return undefined
  }

  // Fetch from backend search API
  useEffect(() => {
    let cancelled = false

    const fetchSearch = async () => {
      try {
        const params = new URLSearchParams()
        if (activeDomains.size > 0) {
          // Map domain keys to agent names
          const domainToAgent: Record<string, string> = {
            flight: 'FlightAgent', news: 'NewsAgent', maritime: 'MaritimeAgent',
            finance: 'FinanceAgent', social: 'SocialAgent',
          }
          const agents = Array.from(activeDomains).map(d => domainToAgent[d]).filter(Boolean)
          if (agents.length > 0) params.set('domains', agents.join(','))
        }
        const minSev = getMinSeverity()
        if (minSev !== undefined) params.set('min_severity', minSev.toString())
        if (dateRange.start) params.set('start', dateRange.start)
        if (dateRange.end) params.set('end', dateRange.end)
        params.set('limit', '50')

        const res = await fetch(`${API_BASE}/api/convergence/search?${params.toString()}`)
        if (res.ok && !cancelled) {
          const data = await res.json()
          setSearchResults(data)
          return
        }
      } catch {}
      // If API fails, fall back to null (use local filtering)
      if (!cancelled) setSearchResults(null)
    }

    fetchSearch()
    return () => { cancelled = true }
  }, [activeDomains, severityFilter, dateRange])

  // Map agent name to domain key for local filtering fallback
  const agentToDomain = (agent: string): string => {
    const map: Record<string, string> = {
      FlightAgent: 'flight', NewsAgent: 'news', MaritimeAgent: 'maritime',
      FinanceAgent: 'finance', SocialAgent: 'social',
    }
    return map[agent] || ''
  }

  const filteredEvents = useMemo(() => {
    // Use search results if available, otherwise filter locally
    if (searchResults !== null) return searchResults

    return convergenceEvents.filter(ev => {
      const hasDomain = ev.contributing_domains.some(d => activeDomains.has(agentToDomain(d)))
      if (!hasDomain && ev.contributing_domains.length > 0) return false

      const score = ev.consensus_score
      let passesSeverity = false
      if (severityFilter.has('critical') && score >= 8) passesSeverity = true
      if (severityFilter.has('high') && score >= 6 && score < 8) passesSeverity = true
      if (severityFilter.has('moderate') && score >= 4 && score < 6) passesSeverity = true
      if (!passesSeverity) return false

      return true
    })
  }, [convergenceEvents, activeDomains, severityFilter, searchResults])

  // Fetch timeline data when an event is selected
  const handleSelect = useCallback(async (id: string | null) => {
    setSelectedId(id)
    if (!id) {
      setTimelineEvent(null)
      return
    }

    // Find the event in filtered list first
    const ev = filteredEvents.find(e => e.id === id) || null
    setTimelineEvent(ev)

    // Then try to fetch enriched timeline from API
    try {
      const res = await fetch(`${API_BASE}/api/convergence/${id}/timeline`)
      if (res.ok) {
        const data = await res.json()
        if (data.event && data.signals) {
          // Merge timeline signals as contributing_signals
          const enriched: ConvergenceEvent = {
            ...data.event,
            contributing_signals: data.signals.map((s: any) => ({
              agent: s.agent_name,
              lat: s.lat,
              lon: s.lon,
              reasoning: s.reasoning,
            })),
          }
          setTimelineEvent(enriched)
        }
      }
    } catch {}
  }, [filteredEvents])

  return (
    <div style={styles.container}>
      <div style={styles.leftCol}>
        <ArchiveFilters
          activeDomains={activeDomains}
          onToggleDomain={toggleDomain}
          severityFilter={severityFilter}
          onToggleSeverity={toggleSeverity}
          dateRange={dateRange}
          onDateChange={handleDateChange}
        />
      </div>
      <div style={styles.centerCol}>
        <ConvergenceLog
          events={filteredEvents}
          selectedId={selectedId}
          onSelect={handleSelect}
        />
      </div>
      <div style={styles.rightCol}>
        <TimelineReplay event={timelineEvent} />
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    flex: 1,
    display: 'grid',
    gridTemplateColumns: '260px 1fr 300px',
    gap: 4,
    padding: 4,
    background: colors.surface,
    overflow: 'hidden',
  },
  leftCol: { overflow: 'hidden' },
  centerCol: { overflow: 'hidden' },
  rightCol: { overflow: 'hidden' },
}

export default ArchiveView
