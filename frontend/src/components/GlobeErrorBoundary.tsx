import React from 'react'
import { colors, fonts } from '../styles/tokens'

interface Props {
  children: React.ReactNode
}

interface State {
  hasError: boolean
  error: string | null
}

class GlobeErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error: error.message }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[VIGIL] Globe renderer error:', error, info.componentStack)
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={styles.container}>
          <span className="material-symbols-outlined" style={styles.icon}>error</span>
          <div style={styles.title}>GLOBE RENDERER ERROR</div>
          <div style={styles.message}>{this.state.error || 'Unknown CesiumJS error'}</div>
          <button style={styles.retryBtn} onClick={this.handleRetry}>
            RETRY RENDERER
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    background: colors.surface,
  },
  icon: {
    fontSize: 48,
    color: colors.error,
    opacity: 0.4,
  },
  title: {
    fontFamily: fonts.headline,
    fontSize: '0.875rem',
    fontWeight: 700,
    color: colors.onSurface,
    letterSpacing: '0.15em',
  },
  message: {
    fontFamily: fonts.mono,
    fontSize: '11px',
    color: colors.onSurfaceVariant,
    maxWidth: 400,
    textAlign: 'center' as const,
  },
  retryBtn: {
    marginTop: 12,
    padding: '10px 24px',
    background: colors.surfaceContainerHigh,
    border: `1px solid ${colors.primary}44`,
    color: colors.primary,
    fontFamily: fonts.headline,
    fontSize: '10px',
    fontWeight: 700,
    letterSpacing: '0.15em',
    cursor: 'pointer',
  },
}

export default GlobeErrorBoundary
