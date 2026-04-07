import React from 'react'
import { colors, fonts, glassPanel } from '../../styles/tokens'
import { Domain } from '../../types/vigil'

interface ArchiveFiltersProps {
  activeDomains: Set<string>
  onToggleDomain: (domain: string) => void
  severityFilter: Set<string>
  onToggleSeverity: (level: string) => void
  dateRange: { start: string; end: string }
  onDateChange: (field: 'start' | 'end', value: string) => void
}

const DOMAINS: { key: string; label: string; color: string }[] = [
  { key: 'flight', label: 'FLIGHT', color: colors.flight },
  { key: 'news', label: 'NEWS', color: colors.news },
  { key: 'maritime', label: 'MARITIME', color: colors.maritime },
  { key: 'finance', label: 'FINANCE', color: colors.finance },
]

const SEVERITIES = [
  { key: 'critical', label: 'CRITICAL', range: '8.0+' },
  { key: 'high', label: 'HIGH', range: '6.0–7.9' },
  { key: 'moderate', label: 'MODERATE', range: '4.0–5.9' },
]

const ArchiveFilters: React.FC<ArchiveFiltersProps> = ({
  activeDomains, onToggleDomain, severityFilter, onToggleSeverity, dateRange, onDateChange,
}) => {
  return (
    <div style={styles.container}>
      <div style={styles.section}>
        <div style={styles.sectionLabel}>ACTIVE DOMAINS</div>
        <div style={styles.domainGrid}>
          {DOMAINS.map(d => {
            const isActive = activeDomains.has(d.key)
            return (
              <button
                key={d.key}
                style={{
                  ...styles.domainBtn,
                  ...(isActive ? { background: `${d.color}1a`, color: d.color } : { background: colors.surfaceContainerHigh, color: `${colors.onSurfaceVariant}80` }),
                }}
                onClick={() => onToggleDomain(d.key)}
              >
                <span style={{
                  ...styles.domainDot,
                  background: isActive ? d.color : colors.outline,
                }} />
                {d.label}
              </button>
            )
          })}
        </div>
      </div>

      <div style={styles.section}>
        <div style={styles.sectionLabel}>SEVERITY THRESHOLD</div>
        {SEVERITIES.map(s => {
          const isActive = severityFilter.has(s.key)
          return (
            <button
              key={s.key}
              style={styles.sevRow}
              onClick={() => onToggleSeverity(s.key)}
            >
              <span style={{
                ...styles.checkbox,
                background: isActive ? colors.primary : 'transparent',
                borderColor: isActive ? colors.primary : colors.outline,
              }}>
                {isActive && <span style={styles.check}>✓</span>}
              </span>
              <span style={styles.sevLabel}>{s.label}</span>
              <span style={styles.sevRange}>{s.range}</span>
            </button>
          )
        })}
      </div>

      <div style={styles.section}>
        <div style={styles.sectionLabel}>DATE RANGE (UTC)</div>
        <input
          type="text"
          value={dateRange.start}
          onChange={(e) => onDateChange('start', e.target.value)}
          placeholder="START_ISO"
          style={styles.dateInput}
        />
        <input
          type="text"
          value={dateRange.end}
          onChange={(e) => onDateChange('end', e.target.value)}
          placeholder="END_ISO"
          style={{ ...styles.dateInput, marginTop: 6 }}
        />
      </div>

      <div style={styles.liveSync}>
        <span style={styles.liveDot} />
        <span style={styles.liveText}>LIVE SYNC ACTIVE</span>
      </div>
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
    padding: 16,
    overflow: 'auto',
  },
  section: {
    marginBottom: 20,
  },
  sectionLabel: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    fontWeight: 600,
    letterSpacing: '0.15em',
    color: colors.outline,
    textTransform: 'uppercase' as const,
    marginBottom: 10,
  },
  domainGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 6,
  },
  domainBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '8px 10px',
    border: 'none',
    cursor: 'pointer',
    fontFamily: fonts.headline,
    fontSize: '10px',
    fontWeight: 600,
    letterSpacing: '0.1em',
    textTransform: 'uppercase' as const,
  },
  domainDot: {
    width: 6,
    height: 6,
    display: 'inline-block',
    flexShrink: 0,
  },
  sevRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '6px 0',
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    width: '100%',
  },
  checkbox: {
    width: 14,
    height: 14,
    border: '1px solid',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  check: {
    fontSize: 10,
    color: colors.surfaceContainerLowest,
    fontWeight: 700,
  },
  sevLabel: {
    fontFamily: fonts.headline,
    fontSize: '0.6875rem',
    fontWeight: 500,
    color: colors.onSurface,
    letterSpacing: '0.08em',
  },
  sevRange: {
    marginLeft: 'auto',
    fontFamily: fonts.mono,
    fontSize: '10px',
    color: colors.outline,
  },
  dateInput: {
    width: '100%',
    background: colors.surfaceContainerLowest,
    border: 'none',
    color: colors.onSurface,
    fontFamily: fonts.mono,
    fontSize: '10px',
    letterSpacing: '0.05em',
    padding: '8px 10px',
    outline: 'none',
  },
  liveSync: {
    marginTop: 'auto',
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    paddingTop: 12,
  },
  liveDot: {
    width: 6,
    height: 6,
    background: colors.secondary,
    animation: 'pulse 2s infinite',
  },
  liveText: {
    fontFamily: fonts.headline,
    fontSize: '9px',
    fontWeight: 600,
    letterSpacing: '0.15em',
    color: colors.secondary,
    textTransform: 'uppercase' as const,
  },
}

export default ArchiveFilters
