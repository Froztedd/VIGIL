import React, { useState } from 'react'
import { colors, fonts, glassPanel } from '../../styles/tokens'

export type GlobeMode = 'standard' | 'nightops' | 'thermal' | 'signalonly'

interface GlobeControlsProps {
  activeMode: GlobeMode
  onModeChange: (mode: GlobeMode) => void
}

const MODES: { id: GlobeMode; icon: string; label: string }[] = [
  { id: 'standard', icon: 'visibility', label: 'Standard' },
  { id: 'nightops', icon: 'night_sight_max', label: 'Night Ops' },
  { id: 'thermal', icon: 'thermostat', label: 'Thermal' },
  { id: 'signalonly', icon: 'scatter_plot', label: 'Signal Only' },
]

const GlobeControls: React.FC<GlobeControlsProps> = ({ activeMode, onModeChange }) => {
  const [hovered, setHovered] = useState<GlobeMode | null>(null)

  return (
    <div style={styles.container}>
      {MODES.map(mode => {
        const isActive = activeMode === mode.id
        const isHover = hovered === mode.id
        return (
          <button
            key={mode.id}
            style={{
              ...styles.btn,
              ...(isActive ? styles.btnActive : {}),
              ...(isHover && !isActive ? styles.btnHover : {}),
            }}
            onClick={() => onModeChange(mode.id)}
            onMouseEnter={() => setHovered(mode.id)}
            onMouseLeave={() => setHovered(null)}
            title={mode.label}
          >
            {isActive && <div style={styles.activeBar} />}
            <span className="material-symbols-outlined" style={{
              fontSize: 16,
              color: isActive ? colors.primary : colors.onSurfaceVariant,
            }}>
              {mode.icon}
            </span>
          </button>
        )
      })}
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    position: 'absolute',
    bottom: 24,
    left: 16,
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    ...glassPanel,
    padding: 4,
    zIndex: 20,
  },
  btn: {
    width: 32,
    height: 32,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'transparent',
    border: 'none',
    cursor: 'pointer',
    position: 'relative',
    transition: 'background 150ms',
  },
  btnActive: {
    background: `${colors.primary}15`,
  },
  btnHover: {
    background: `${colors.surfaceContainerHighest}`,
  },
  activeBar: {
    position: 'absolute',
    left: 0,
    top: 4,
    bottom: 4,
    width: 2,
    background: colors.primary,
  },
}

export default GlobeControls
