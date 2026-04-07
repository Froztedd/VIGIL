// VIGIL Design System — "The Sentinel Protocol"
// All color, typography, and spacing tokens

export const colors = {
  // Surface Hierarchy
  surface: '#050f18',
  surfaceContainerLow: '#08151f',
  surfaceContainerHigh: '#12212d',
  surfaceContainerHighest: '#172735',
  surfaceContainerLowest: '#000000',
  surfaceBright: '#1c2e3c',
  surfaceContainer: '#0d1b26',

  // Domain Colors
  flight: '#96c8fd',
  news: '#ff716c',
  maritime: '#adf0da',
  finance: '#c0b9fe',
  social: '#FAC775',

  // Semantic
  primary: '#96c8fd',
  primaryContainer: '#2a4a6b',
  onPrimaryContainer: '#c8e2ff',
  secondary: '#adf0da',
  tertiary: '#cfc9ff',
  error: '#ff716c',
  errorDim: '#d7383b',

  // Text
  onSurface: '#e4effd',
  onSurfaceVariant: '#a1acb9',
  outline: '#6b7782',
  outlineVariant: '#3e4954',

  // Agent name -> domain color mapping
  agentDomain: {
    FlightAgent: '#96c8fd',
    NewsAgent: '#ff716c',
    MaritimeAgent: '#adf0da',
    FinanceAgent: '#c0b9fe',
    SocialAgent: '#FAC775',
  } as Record<string, string>,

  // Domain key -> color mapping
  domain: {
    flight: '#96c8fd',
    news: '#ff716c',
    maritime: '#adf0da',
    finance: '#c0b9fe',
    social: '#FAC775',
  } as Record<string, string>,
} as const

export const fonts = {
  headline: "'Space Grotesk', sans-serif",
  body: "'Inter', sans-serif",
  mono: "'JetBrains Mono', monospace",
} as const

export const fontSizes = {
  displayLg: '3.5rem',
  headlineSm: '1.5rem',
  titleSm: '0.875rem',
  bodyMd: '0.875rem',
  labelSm: '0.6875rem',
  labelMd: '0.75rem',
  labelXs: '0.5625rem', // 9px — for status bar and tiny labels
} as const

export const glassPanel = {
  background: 'rgba(23, 39, 53, 0.6)',
  backdropFilter: 'blur(12px)',
} as const

export const gradientButton = {
  background: 'linear-gradient(135deg, #96c8fd, #2a4a6b)',
} as const
