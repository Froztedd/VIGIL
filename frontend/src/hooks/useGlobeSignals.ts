import { useRef, useCallback } from 'react'
import { AgentRun, ConvergenceEvent } from '../types/vigil'

const DOMAIN_COLORS: Record<string, string> = {
  flight: '#85B7EB',
  news: '#F09595',
  maritime: '#9FE1CB',
  finance: '#FAC775',
  social: '#AFA9EC',
}

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: '#FF3B3B',
  HIGH: '#FF8C42',
  MEDIUM: '#FAC775',
  LOW: '#9FE1CB',
}

export function useGlobeSignals() {
  const signalBuffer = useRef<AgentRun[]>([])
  const convergenceBuffer = useRef<ConvergenceEvent[]>([])

  const addSignal = useCallback((run: AgentRun) => {
    signalBuffer.current = [run, ...signalBuffer.current].slice(0, 200)
  }, [])

  const addConvergence = useCallback((event: ConvergenceEvent) => {
    convergenceBuffer.current = [event, ...convergenceBuffer.current].slice(0, 50)
  }, [])

  return {
    signalBuffer,
    convergenceBuffer,
    addSignal,
    addConvergence,
    DOMAIN_COLORS,
    SEVERITY_COLORS,
  }
}
