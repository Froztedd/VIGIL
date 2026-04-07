import React, { useState, useCallback, useRef, useEffect } from 'react'
import { colors, fonts, glassPanel, gradientButton } from '../../styles/tokens'
import { ConvergenceEvent, ContributingSignal } from '../../types/vigil'

interface TimelineReplayProps {
  event: ConvergenceEvent | null
}

const TimelineReplay: React.FC<TimelineReplayProps> = ({ event }) => {
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentStep, setCurrentStep] = useState(0)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const signals = event?.contributing_signals || []
  const totalSteps = signals.length

  useEffect(() => {
    // Reset on event change
    setCurrentStep(0)
    setIsPlaying(false)
    if (intervalRef.current) clearInterval(intervalRef.current)
  }, [event?.id])

  const play = useCallback(() => {
    if (totalSteps === 0) return
    setIsPlaying(true)
    intervalRef.current = setInterval(() => {
      setCurrentStep(prev => {
        if (prev >= totalSteps - 1) {
          setIsPlaying(false)
          if (intervalRef.current) clearInterval(intervalRef.current)
          return totalSteps - 1
        }
        return prev + 1
      })
    }, 500)
  }, [totalSteps])

  const pause = useCallback(() => {
    setIsPlaying(false)
    if (intervalRef.current) clearInterval(intervalRef.current)
  }, [])

  const rewind = useCallback(() => {
    setCurrentStep(0)
    setIsPlaying(false)
    if (intervalRef.current) clearInterval(intervalRef.current)
  }, [])

  if (!event) {
    return (
      <div style={styles.container}>
        <div style={styles.header}>
          <span style={styles.headerTitle}>VISUAL INTELLIGENCE REPLAY</span>
        </div>
        <div style={styles.emptyState}>
          <span className="material-symbols-outlined" style={{ fontSize: 36, color: colors.primary, opacity: 0.2 }}>play_circle</span>
          <div style={styles.emptyText}>Select a convergence event to replay</div>
        </div>
      </div>
    )
  }

  const progress = totalSteps > 0 ? ((currentStep + 1) / totalSteps) * 100 : 0

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span style={styles.headerTitle}>VISUAL INTELLIGENCE REPLAY</span>
        <span style={styles.seqId}>{event.id.slice(0, 16)}</span>
      </div>

      {/* Scrubber */}
      <div style={styles.scrubber}>
        <div style={styles.progressTrack}>
          <div style={{ ...styles.progressFill, width: `${progress}%` }} />
        </div>
        <div style={styles.controls}>
          <button style={styles.controlBtn} onClick={rewind}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>replay</span>
          </button>
          <button style={styles.controlBtn} onClick={isPlaying ? pause : play}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
              {isPlaying ? 'pause' : 'play_arrow'}
            </span>
          </button>
          <span style={styles.timer}>T+ {(currentStep * 0.5).toFixed(1)}s</span>
        </div>
      </div>

      {/* Stats */}
      <div style={styles.stats}>
        <div style={styles.statBlock}>
          <div style={styles.statLabel}>NODES IMPACTED</div>
          <div style={styles.statValue}>{signals.length}</div>
        </div>
        <div style={styles.statBlock}>
          <div style={styles.statLabel}>ANOMALY PEAK</div>
          <div style={{ ...styles.statValue, color: colors.error }}>
            {event.consensus_score.toFixed(1)}σ
          </div>
        </div>
      </div>

      {/* Meta */}
      <div style={styles.meta}>
        <div style={styles.metaRow}>
          <span style={styles.metaLabel}>ORIGIN COORDINATES</span>
          <span style={styles.metaValue}>
            {event.lat.toFixed(4)}, {event.lon.toFixed(4)}
          </span>
        </div>
        <div style={styles.metaRow}>
          <span style={styles.metaLabel}>ENTITY HASH</span>
          <span style={styles.metaValue}>{event.id.slice(0, 24)}</span>
        </div>
      </div>

      {/* Replay signal list */}
      <div style={styles.signalList}>
        {signals.slice(0, currentStep + 1).map((sig, idx) => (
          <div key={idx} style={styles.signalItem}>
            <span style={styles.signalAgent}>{sig.agent}</span>
            <span style={styles.signalCoords}>{sig.lat.toFixed(1)}°, {sig.lon.toFixed(1)}°</span>
          </div>
        ))}
      </div>

      <button style={styles.reconBtn}>
        REPLAY FULL TIMELINE
      </button>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    ...glassPanel,
    background: 'rgba(23, 39, 53, 0.6)',
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    overflow: 'hidden',
  },
  header: {
    padding: '14px 16px 8px',
  },
  headerTitle: {
    fontFamily: fonts.headline,
    fontSize: '0.6875rem',
    fontWeight: 600,
    letterSpacing: '0.15em',
    color: colors.onSurfaceVariant,
    display: 'block',
    marginBottom: 2,
  },
  seqId: {
    fontFamily: fonts.mono,
    fontSize: '10px',
    color: colors.primary,
  },
  emptyState: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyText: {
    fontFamily: fonts.body,
    fontSize: '0.75rem',
    color: colors.onSurfaceVariant,
    opacity: 0.5,
  },
  scrubber: {
    padding: '12px 16px',
  },
  progressTrack: {
    height: 3,
    background: colors.surfaceContainerLowest,
    marginBottom: 8,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    background: colors.primary,
    transition: 'width 200ms ease-out',
  },
  controls: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  },
  controlBtn: {
    background: colors.surfaceContainerHigh,
    border: 'none',
    color: colors.onSurface,
    cursor: 'pointer',
    padding: 4,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timer: {
    fontFamily: fonts.mono,
    fontSize: '0.75rem',
    fontWeight: 600,
    color: colors.primary,
    marginLeft: 'auto',
  },
  stats: {
    display: 'flex',
    gap: 16,
    padding: '0 16px 12px',
  },
  statBlock: {},
  statLabel: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    fontWeight: 500,
    letterSpacing: '0.12em',
    color: colors.outline,
    textTransform: 'uppercase' as const,
    marginBottom: 2,
  },
  statValue: {
    fontFamily: fonts.headline,
    fontSize: '1.5rem',
    fontWeight: 700,
    color: colors.onSurface,
    lineHeight: 1,
  },
  meta: {
    padding: '0 16px 12px',
  },
  metaRow: {
    display: 'flex',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  metaLabel: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    color: colors.outline,
    letterSpacing: '0.1em',
  },
  metaValue: {
    fontFamily: fonts.mono,
    fontSize: '10px',
    color: colors.onSurfaceVariant,
  },
  signalList: {
    flex: 1,
    overflowY: 'auto',
    padding: '0 16px',
  },
  signalItem: {
    display: 'flex',
    justifyContent: 'space-between',
    padding: '4px 8px',
    marginBottom: 2,
    background: colors.surfaceContainerHigh,
    animation: 'slideDown 200ms ease-out',
  },
  signalAgent: {
    fontFamily: fonts.headline,
    fontSize: '10px',
    fontWeight: 600,
    color: colors.onSurface,
  },
  signalCoords: {
    fontFamily: fonts.mono,
    fontSize: '10px',
    color: colors.outline,
  },
  reconBtn: {
    margin: 16,
    ...gradientButton,
    color: colors.onPrimaryContainer,
    fontFamily: fonts.headline,
    fontSize: '10px',
    fontWeight: 700,
    letterSpacing: '0.15em',
    textTransform: 'uppercase' as const,
    padding: '10px 0',
    border: 'none',
    cursor: 'pointer',
  },
}

export default TimelineReplay
