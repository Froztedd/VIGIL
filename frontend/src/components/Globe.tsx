import React, { useEffect, useRef, useCallback, useState } from 'react'
import {
  Viewer,
} from 'resium'
import {
  Ion,
  Cartesian3,
  Color,
  ColorMaterialProperty,
  Viewer as CesiumViewer,
  CallbackProperty,
  Cartographic,
  Math as CesiumMath,
  Ellipsoid,
  ScreenSpaceEventType,
  defined,
  SceneTransforms,
  JulianDate,
} from 'cesium'
import { AgentRun, ConvergenceEvent } from '../types/vigil'
import GlobeControls, { GlobeMode } from './globe/GlobeControls'
import RegionInspector from './globe/RegionInspector'

const cesiumToken = (import.meta as any).env?.VITE_CESIUM_ION_TOKEN || ''
if (cesiumToken) {
  Ion.defaultAccessToken = cesiumToken
}

const DOMAIN_COLORS: Record<string, Color> = {
  flight: Color.fromCssColorString('#96c8fd'),
  news: Color.fromCssColorString('#ff716c'),
  maritime: Color.fromCssColorString('#adf0da'),
  finance: Color.fromCssColorString('#c0b9fe'),
  social: Color.fromCssColorString('#FAC775'),
}

const SEVERITY_BORDER: Record<string, Color> = {
  CRITICAL: Color.fromCssColorString('#FF3B3B'),
  HIGH: Color.fromCssColorString('#FF8C42'),
  MEDIUM: Color.fromCssColorString('#FAC775'),
  LOW: Color.fromCssColorString('#9FE1CB'),
}

interface GlobeProps {
  agentRuns: AgentRun[]
  convergenceEvents: ConvergenceEvent[]
  onConvergenceClick: (eventId: string) => void
  onRegionDrillDown?: (lat: number, lon: number) => void
}

const creditContainerEl = document.createElement('div')

const Globe: React.FC<GlobeProps> = ({ agentRuns, convergenceEvents, onConvergenceClick, onRegionDrillDown }) => {
  const viewerRef = useRef<CesiumViewer | null>(null)
  const pulseEntities = useRef<Map<string, any>>(new Map())
  const convergenceEntities = useRef<Map<string, any>>(new Map())
  const [globeMode, setGlobeMode] = useState<GlobeMode>('standard')
  const [inspector, setInspector] = useState<{
    lat: number; lon: number; x: number; y: number
  } | null>(null)

  const initialPosition = Cartesian3.fromDegrees(20, 15, 22000000)

  // Get nearby signals for inspector — call API then fall back to client-side
  const [inspectorSignals, setInspectorSignals] = useState<AgentRun[]>([])
  const [inspectorLoading, setInspectorLoading] = useState(false)

  const fetchNearbySignals = useCallback(async (lat: number, lon: number) => {
    setInspectorLoading(true)
    try {
      const API_BASE = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:8000'
      const res = await fetch(`${API_BASE}/api/signals/nearby?lat=${lat}&lon=${lon}&radius_km=500&limit=5`)
      if (res.ok) {
        const data = await res.json()
        setInspectorSignals(data)
        setInspectorLoading(false)
        return
      }
    } catch {}
    // Fallback to client-side filtering
    const maxDist = 500
    const nearby = agentRuns.filter(run => {
      const dLat = (run.lat - lat) * Math.PI / 180
      const dLon = (run.lon - lon) * Math.PI / 180
      const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(lat * Math.PI / 180) * Math.cos(run.lat * Math.PI / 180) *
        Math.sin(dLon / 2) ** 2
      const dist = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
      return dist <= maxDist
    }).slice(0, 5)
    setInspectorSignals(nearby)
    setInspectorLoading(false)
  }, [agentRuns])

  // Count distinct domains near a signal for dot sizing
  const getRegionAgentCount = useCallback((run: AgentRun): number => {
    const domain = run.agent_name?.toLowerCase()?.replace('agent', '') || ''
    const nearby = agentRuns.filter(r => {
      if (r.id === run.id) return false
      const dLat = (r.lat - run.lat) * Math.PI / 180
      const dLon = (r.lon - run.lon) * Math.PI / 180
      const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(run.lat * Math.PI / 180) * Math.cos(r.lat * Math.PI / 180) *
        Math.sin(dLon / 2) ** 2
      const dist = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
      return dist <= 500
    })
    const domains = new Set([domain])
    nearby.forEach(r => domains.add(r.agent_name?.toLowerCase()?.replace('agent', '') || ''))
    return domains.size
  }, [agentRuns])

  const animateSignalPulse = useCallback((viewer: CesiumViewer, run: AgentRun) => {
    if (!viewer || viewer.isDestroyed()) return

    const startTime = JulianDate.now()
    const duration = 3000
    const maxRadius = 200000 * Math.max(0.3, run.severity_score / 10)
    const color = DOMAIN_COLORS[run.agent_name?.toLowerCase()?.replace('agent', '')] ||
                  DOMAIN_COLORS['news'] || Color.WHITE

    const position = Cartesian3.fromDegrees(run.lon, run.lat)

    const pulseEntity = viewer.entities.add({
      position,
      ellipse: {
        semiMajorAxis: new CallbackProperty((time) => {
          const tick = time ?? JulianDate.now()
          const elapsed = Math.max(0, JulianDate.secondsDifference(tick, startTime) * 1000)
          const t = Math.min(elapsed / duration, 1.0)
          return Math.max(1, maxRadius * t)
        }, false) as any,
        semiMinorAxis: new CallbackProperty((time) => {
          const tick = time ?? JulianDate.now()
          const elapsed = Math.max(0, JulianDate.secondsDifference(tick, startTime) * 1000)
          const t = Math.min(elapsed / duration, 1.0)
          return Math.max(1, maxRadius * t)
        }, false) as any,
        material: new ColorMaterialProperty(
          new CallbackProperty((time) => {
            const tick = time ?? JulianDate.now()
            const elapsed = Math.max(0, JulianDate.secondsDifference(tick, startTime) * 1000)
            const t = Math.min(elapsed / duration, 1.0)
            return color.withAlpha(0.4 * (1 - t))
          }, false)
        ) as any,
        height: 0,
      },
    })

    // Dot sizing: 1 agent=6px, 2=10px, 3+=16px with amber outline
    const agentCount = getRegionAgentCount(run)
    const dotSize = agentCount >= 3 ? 16 : agentCount === 2 ? 10 : 6
    const useAmberOutline = agentCount >= 3
    const AMBER = Color.fromCssColorString('#FF8C42')

    const pointEntity = viewer.entities.add({
      position,
      point: {
        pixelSize: dotSize,
        color: color.withAlpha(0.9),
        outlineColor: useAmberOutline ? AMBER : color.withAlpha(0.5),
        outlineWidth: useAmberOutline ? 3 : 2,
      },
      properties: {
        signalId: run.id,
        type: 'signal',
      } as any,
    })

    pulseEntities.current.set(run.id, { pulse: pulseEntity, point: pointEntity })

    setTimeout(() => {
      if (!viewer.isDestroyed()) {
        try { viewer.entities.remove(pulseEntity) } catch {}
      }
    }, duration + 1000)

    setTimeout(() => {
      if (!viewer.isDestroyed()) {
        try { viewer.entities.remove(pointEntity) } catch {}
      }
      pulseEntities.current.delete(run.id)
    }, 60000)
  }, [])

  const animateConvergence = useCallback((viewer: CesiumViewer, event: ConvergenceEvent) => {
    if (!viewer || viewer.isDestroyed()) return

    const startTime = JulianDate.now()
    const position = Cartesian3.fromDegrees(event.lon, event.lat)
    const shockwaveDuration = 2500
    const maxShockwaveRadius = 600000
    const severityColor = SEVERITY_BORDER[event.severity] || Color.YELLOW

    const shockwave = viewer.entities.add({
      position,
      ellipse: {
        semiMajorAxis: new CallbackProperty((time) => {
          const tick = time ?? JulianDate.now()
          const elapsed = Math.max(0, JulianDate.secondsDifference(tick, startTime) * 1000)
          const t = Math.min(elapsed / shockwaveDuration, 1.0)
          return Math.max(1, maxShockwaveRadius * t)
        }, false) as any,
        semiMinorAxis: new CallbackProperty((time) => {
          const tick = time ?? JulianDate.now()
          const elapsed = Math.max(0, JulianDate.secondsDifference(tick, startTime) * 1000)
          const t = Math.min(elapsed / shockwaveDuration, 1.0)
          return Math.max(1, maxShockwaveRadius * t)
        }, false) as any,
        material: new ColorMaterialProperty(
          new CallbackProperty((time) => {
            const tick = time ?? JulianDate.now()
            const elapsed = Math.max(0, JulianDate.secondsDifference(tick, startTime) * 1000)
            const t = Math.min(elapsed / shockwaveDuration, 1.0)
            return severityColor.withAlpha(0.3 * (1 - t))
          }, false)
        ) as any,
        height: 0,
      },
    })

    const arcEntities: any[] = []
    if (event.contributing_signals) {
      event.contributing_signals.forEach((sig, idx) => {
        setTimeout(() => {
          if (viewer.isDestroyed()) return
          const arcEntity = viewer.entities.add({
            polyline: {
              positions: Cartesian3.fromDegreesArray([
                sig.lon, sig.lat,
                event.lon, event.lat,
              ]),
              width: 2,
              material: Color.fromCssColorString('#FAC775').withAlpha(0.7),
            },
          })
          arcEntities.push(arcEntity)
        }, 500 + idx * 200)
      })
    }

    const marker = viewer.entities.add({
      position,
      point: {
        pixelSize: 14,
        color: Color.fromCssColorString('#FAC775').withAlpha(0.9),
        outlineColor: Color.fromCssColorString('#D4930A'),
        outlineWidth: 3,
      },
      properties: {
        convergenceId: event.id,
        type: 'convergence',
      } as any,
    })

    convergenceEntities.current.set(event.id, { shockwave, arcs: arcEntities, marker })

    setTimeout(() => {
      if (!viewer.isDestroyed()) {
        try { viewer.entities.remove(shockwave) } catch {}
      }
    }, shockwaveDuration + 500)

    setTimeout(() => {
      arcEntities.forEach(e => {
        if (!viewer.isDestroyed()) {
          try { viewer.entities.remove(e) } catch {}
        }
      })
    }, 30000)

    if (event.severity === 'CRITICAL') {
      viewer.camera.flyTo({
        destination: Cartesian3.fromDegrees(event.lon, event.lat, 3000000),
        duration: 2.5,
      })
    }
  }, [])

  const handleClick = useCallback((e: any) => {
    const viewer = viewerRef.current
    if (!viewer || viewer.isDestroyed()) return

    const picked = viewer.scene.pick(e.position)
    if (picked?.id?.properties) {
      const props = picked.id.properties
      const convergenceId = props.convergenceId?.getValue()
      if (convergenceId) {
        setInspector(null)
        onConvergenceClick(convergenceId)
        return
      }
    }

    // Globe click — show region inspector
    const ray = viewer.camera.getPickRay(e.position)
    if (ray) {
      const cartesian = viewer.scene.globe.pick(ray, viewer.scene)
      if (cartesian) {
        const carto = Cartographic.fromCartesian(cartesian)
        const lat = CesiumMath.toDegrees(carto.latitude)
        const lon = CesiumMath.toDegrees(carto.longitude)
        setInspector({ lat, lon, x: e.position.x, y: e.position.y })
        fetchNearbySignals(lat, lon)
      }
    }
  }, [onConvergenceClick])

  const processedSignals = useRef<Set<string>>(new Set())
  const processedConvergences = useRef<Set<string>>(new Set())

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || viewer.isDestroyed()) return

    agentRuns.forEach(run => {
      if (!processedSignals.current.has(run.id)) {
        processedSignals.current.add(run.id)
        animateSignalPulse(viewer, run)
      }
    })

    if (processedSignals.current.size > 500) {
      const arr = Array.from(processedSignals.current)
      processedSignals.current = new Set(arr.slice(-300))
    }
  }, [agentRuns, animateSignalPulse])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || viewer.isDestroyed()) return

    convergenceEvents.forEach(event => {
      if (!processedConvergences.current.has(event.id)) {
        processedConvergences.current.add(event.id)
        animateConvergence(viewer, event)
      }
    })
  }, [convergenceEvents, animateConvergence])

  // CSS filter class for globe mode
  const modeClass = globeMode !== 'standard' ? `globe-mode-${globeMode}` : ''

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <div
        className={modeClass}
        style={{
          width: '100%',
          height: '100%',
          transition: 'filter 500ms ease',
          position: 'relative',
        }}
      >
        <Viewer
          full
          ref={(e: any) => {
            if (e?.cesiumElement) {
              viewerRef.current = e.cesiumElement
              const v = e.cesiumElement
              v.scene.globe.enableLighting = false
              v.scene.skyAtmosphere.show = true
              v.scene.fog.enabled = true
              v.scene.backgroundColor = Color.fromCssColorString('#050f18')

              v.screenSpaceEventHandler.setInputAction(
                handleClick,
                1 // LEFT_CLICK
              )
            }
          }}
          timeline={false}
          animation={false}
          baseLayerPicker={false}
          geocoder={false}
          homeButton={false}
          sceneModePicker={false}
          navigationHelpButton={false}
          infoBox={false}
          selectionIndicator={false}
          fullscreenButton={false}
          vrButton={false}
          scene3DOnly={true}
          shadows={false}
          skyBox={false}
          creditContainer={creditContainerEl}
        />
        {globeMode === 'nightops' && <div className="globe-scanlines" style={styles.scanlines} />}
      </div>

      <GlobeControls activeMode={globeMode} onModeChange={setGlobeMode} />

      {inspector && (
        <RegionInspector
          lat={inspector.lat}
          lon={inspector.lon}
          nearbySignals={inspectorSignals}
          screenPosition={{ x: inspector.x, y: inspector.y }}
          onClose={() => setInspector(null)}
          onDrillDown={(lat, lon) => {
            setInspector(null)
            onRegionDrillDown?.(lat, lon)
          }}
        />
      )}

      <style>{`
        .globe-mode-nightops {
          filter: hue-rotate(120deg) saturate(0.6) brightness(0.8);
        }
        .globe-mode-thermal {
          filter: hue-rotate(-30deg) saturate(1.5) contrast(1.2);
        }
        .globe-mode-signalonly {
          filter: brightness(0.15) contrast(0.5);
        }
      `}</style>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  scanlines: {
    position: 'absolute',
    inset: 0,
    zIndex: 5,
    pointerEvents: 'none',
    background: `repeating-linear-gradient(
      to bottom,
      transparent 0px,
      transparent 2px,
      rgba(0, 255, 0, 0.03) 2px,
      rgba(0, 255, 0, 0.03) 4px
    )`,
  },
}

export default Globe
