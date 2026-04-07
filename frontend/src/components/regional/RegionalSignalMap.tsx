import React, { useEffect, useRef } from 'react'
import { colors, fonts } from '../../styles/tokens'
import type { AgentRun } from '../../types/vigil'

interface RegionalSignalMapProps {
  signals: AgentRun[]
  centerLat: number
  centerLon: number
  radiusKm?: number
}

const DOMAIN_COLORS: Record<string, string> = colors.domain as Record<string, string>

function domainFromAgent(name: string): string {
  return name.toLowerCase().replace('agent', '')
}

const RegionalSignalMap: React.FC<RegionalSignalMapProps> = ({
  signals, centerLat, centerLon, radiusKm = 500,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const rect = canvas.getBoundingClientRect()
    const w = rect.width * 2  // 2x for retina
    const h = rect.height * 2
    canvas.width = w
    canvas.height = h
    ctx.scale(2, 2)

    const dw = rect.width
    const dh = rect.height
    const cx = dw / 2
    const cy = dh / 2

    // Degrees per pixel (~111km per degree at equator)
    const degSpan = radiusKm / 111
    const pxPerDeg = Math.min(dw, dh) / 2 / degSpan

    // Background
    ctx.fillStyle = colors.surfaceContainerLowest
    ctx.fillRect(0, 0, dw, dh)

    // Grid lines every ~100km
    const gridStep = 100 / 111 // ~100km in degrees
    ctx.strokeStyle = colors.outlineVariant + '33'
    ctx.lineWidth = 0.5

    const gridCount = Math.ceil(degSpan / gridStep)
    for (let i = -gridCount; i <= gridCount; i++) {
      // Vertical lines (longitude)
      const gx = cx + i * gridStep * pxPerDeg
      ctx.beginPath()
      ctx.moveTo(gx, 0)
      ctx.lineTo(gx, dh)
      ctx.stroke()

      // Horizontal lines (latitude)
      const gy = cy + i * gridStep * pxPerDeg
      ctx.beginPath()
      ctx.moveTo(0, gy)
      ctx.lineTo(dw, gy)
      ctx.stroke()
    }

    // Crosshair at center
    ctx.strokeStyle = colors.primary + '66'
    ctx.lineWidth = 1
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(cx, 0)
    ctx.lineTo(cx, dh)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, cy)
    ctx.lineTo(dw, cy)
    ctx.stroke()
    ctx.setLineDash([])

    // Center marker
    ctx.fillStyle = colors.primary
    ctx.beginPath()
    ctx.arc(cx, cy, 3, 0, Math.PI * 2)
    ctx.fill()

    // Range rings (250km, 500km)
    for (const ringKm of [250, radiusKm]) {
      const ringDeg = ringKm / 111
      const ringPx = ringDeg * pxPerDeg
      ctx.strokeStyle = colors.outline + '44'
      ctx.lineWidth = 0.5
      ctx.setLineDash([2, 4])
      ctx.beginPath()
      ctx.arc(cx, cy, ringPx, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])

      // Range label
      ctx.fillStyle = colors.outline
      ctx.font = `9px ${fonts.mono}`
      ctx.textAlign = 'left'
      ctx.fillText(`${ringKm}km`, cx + ringPx + 4, cy - 2)
    }

    // Plot signals
    for (const sig of signals) {
      const dLon = sig.lon - centerLon
      const dLat = sig.lat - centerLat
      const sx = cx + dLon * pxPerDeg
      const sy = cy - dLat * pxPerDeg // Y inverted

      // Skip if outside canvas
      if (sx < -10 || sx > dw + 10 || sy < -10 || sy > dh + 10) continue

      const domain = domainFromAgent(sig.agent_name)
      const color = DOMAIN_COLORS[domain] || colors.primary
      const dotSize = 3 + sig.severity_score * 1.5

      // Glow
      ctx.fillStyle = color + '33'
      ctx.beginPath()
      ctx.arc(sx, sy, dotSize + 4, 0, Math.PI * 2)
      ctx.fill()

      // Dot
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(sx, sy, dotSize, 0, Math.PI * 2)
      ctx.fill()
    }

    // Coordinate labels
    ctx.fillStyle = colors.outline
    ctx.font = `9px ${fonts.mono}`
    ctx.textAlign = 'center'
    ctx.fillText(`${centerLat.toFixed(1)}°, ${centerLon.toFixed(1)}°`, cx, dh - 8)

    // Signal count
    ctx.fillStyle = colors.onSurfaceVariant
    ctx.font = `bold 10px ${fonts.headline}`
    ctx.textAlign = 'left'
    ctx.fillText(`${signals.length} SIGNALS`, 8, 16)

  }, [signals, centerLat, centerLon, radiusKm])

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
      }}
    />
  )
}

export default RegionalSignalMap
