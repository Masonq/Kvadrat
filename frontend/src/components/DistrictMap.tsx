import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, Map as MLMap, MapLayerMouseEvent } from 'maplibre-gl'
import { STYLES, FONT } from './MapView'
import { api } from '../api'

type D = { name: string; lat: number; lng: number; n: number }

/** Mini map of districts: bubbles sized by number of listings, tap to (de)select. */
export default function DistrictMap({ city, items, selected, onToggle, className = 'dmap' }: { city: string; items: D[]; selected: string[]; onToggle: (name: string) => void; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MLMap | null>(null)
  const [ready, setReady] = useState(false)
  const [shapes, setShapes] = useState(false)
  const toggle = useRef(onToggle)
  toggle.current = onToggle

  // label points: from the real outlines once loaded (OSM label point / visual centre), else the stored centre
  const labelAt = useRef<Record<string, [number, number]>>({})
  const data = (sel: string[]) => ({
    type: 'FeatureCollection' as const,
    features: items.map((d) => ({
      type: 'Feature' as const,
      properties: { name: d.name, n: d.n, sel: sel.includes(d.name) },
      geometry: { type: 'Point' as const, coordinates: labelAt.current[d.name] || [d.lng, d.lat] },
    })),
  })

  useEffect(() => {
    if (!box.current || !items.length) return
    // frame the busy core (top districts by listings), outskirts stay reachable by panning
    const core = [...items].sort((a, b) => b.n - a.n).slice(0, 9)
    const b = new maplibregl.LngLatBounds()
    core.forEach((d) => b.extend([d.lng, d.lat]))
    const m = new maplibregl.Map({
      container: box.current, style: STYLES.dark, bounds: b, fitBoundsOptions: { padding: { top: 140, bottom: 200, left: 30, right: 30 } },
      attributionControl: false, dragRotate: false, pitchWithRotate: false, cooperativeGestures: false,
    })
    m.touchZoomRotate.disableRotation()
    m.on('load', () => {
      for (const l of m.getStyle().layers || []) {
        if (l.type === 'symbol' && /place|suburb|neighbourhood|quarter|poi/i.test(l.id)) m.setLayoutProperty(l.id, 'visibility', 'none')
      }
      m.addSource('d', { type: 'geojson', data: data(selected) })
      m.addSource('shapes', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, promoteId: 'name' })
      m.addLayer({ id: 'shape-fill', type: 'fill', source: 'shapes', paint: {
        'fill-color': ['case', ['boolean', ['feature-state', 'sel'], false], '#ff2d55', '#ffffff'],
        'fill-opacity': ['case', ['boolean', ['feature-state', 'sel'], false], 0.38, 0.05],
        'fill-opacity-transition': { duration: 250 },
      } })
      m.addLayer({ id: 'shape-line', type: 'line', source: 'shapes', paint: {
        'line-color': ['case', ['boolean', ['feature-state', 'sel'], false], '#ff2d55', 'rgba(255,255,255,0.35)'],
        'line-width': ['case', ['boolean', ['feature-state', 'sel'], false], 2, 1],
      } })
      api<{ type: "FeatureCollection"; features: any[] }>(`/api/districts/${city}`).then((fc) => {
        if (!fc.features?.length || !map.current) return
        for (const ft of fc.features) if (ft.properties?.label) labelAt.current[ft.properties.name] = ft.properties.label
        ;(m.getSource('shapes') as GeoJSONSource).setData(fc as any)
        // frame the real outlines of the busiest districts
        const top = new Set([...items].sort((a, b) => b.n - a.n).slice(0, 9).map((d) => d.name))
        const bb = new maplibregl.LngLatBounds()
        const walk = (c: any): void => { if (typeof c[0] === 'number') bb.extend(c as [number, number]); else c.forEach(walk) }
        for (const ft of fc.features) if (top.has(ft.properties?.name)) walk(ft.geometry.coordinates)
        if (!bb.isEmpty()) m.fitBounds(bb, { padding: { top: 120, bottom: 180, left: 20, right: 20 }, duration: 0 })
        setShapes(true)
      }).catch(() => {})
      m.addLayer({ id: 'd-halo', type: 'circle', source: 'd', paint: {
        'circle-radius': ['interpolate', ['linear'], ['get', 'n'], 0, 8, 50, 13, 200, 19, 400, 24],
        'circle-color': ['case', ['get', 'sel'], '#ff2d55', '#ffffff'],
        'circle-opacity': ['case', ['get', 'sel'], 0.95, ['>', ['get', 'n'], 0], 0.16, 0.06],
        'circle-stroke-color': ['case', ['get', 'sel'], '#ffffff', 'rgba(255,255,255,0.55)'],
        'circle-stroke-width': ['case', ['get', 'sel'], 2, 1],
        'circle-radius-transition': { duration: 300 }, 'circle-color-transition': { duration: 250 },
      } })
      m.addLayer({ id: 'd-label', type: 'symbol', source: 'd', layout: {
        'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11.5, 'text-offset': [0, 1.9], 'text-anchor': 'top',
        'text-allow-overlap': false, 'text-optional': true, 'text-padding': 1,
        'symbol-sort-key': ['case', ['get', 'sel'], 0, ['-', 10000, ['get', 'n']]],
      }, paint: { 'text-color': ['case', ['get', 'sel'], '#ffffff', 'rgba(255,255,255,0.72)'], 'text-halo-color': 'rgba(0,0,0,0.85)', 'text-halo-width': 1.4 } })
      m.addLayer({ id: 'd-n', type: 'symbol', source: 'd', filter: ['>', ['get', 'n'], 0], layout: {
        'text-field': ['to-string', ['get', 'n']], 'text-font': FONT, 'text-size': 10.5, 'text-allow-overlap': true,
      }, paint: { 'text-color': ['case', ['get', 'sel'], '#ffffff', 'rgba(255,255,255,0.9)'] } })
      const click = (e: MapLayerMouseEvent) => { const f = e.features?.[0]; if (f) toggle.current(f.properties!.name as string) }
      m.on('click', 'shape-fill', (e: MapLayerMouseEvent) => { const f = e.features?.[0]; if (f && !m.queryRenderedFeatures(e.point, { layers: ['d-halo'] }).length) toggle.current(f.properties!.name as string) })
      for (const l of ['d-halo', 'd-label', 'shape-fill']) {
        m.on('click', l, click)
        m.on('mouseenter', l, () => { m.getCanvas().style.cursor = 'pointer' })
        m.on('mouseleave', l, () => { m.getCanvas().style.cursor = '' })
      }
      setReady(true)
    })
    map.current = m
    return () => { m.remove(); map.current = null; setReady(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, items.map((d) => d.name).join()])

  useEffect(() => {
    if (!ready || !map.current) return
    const m = map.current
    ;(m.getSource('d') as GeoJSONSource | undefined)?.setData(data(selected))
    if (shapes) for (const d of items) m.setFeatureState({ source: 'shapes', id: d.name }, { sel: selected.includes(d.name) })
    if (shapes) {
      m.setPaintProperty('d-halo', 'circle-radius', ['interpolate', ['linear'], ['get', 'n'], 0, 0, 1, 9, 100, 11, 400, 13])
      m.setPaintProperty('d-halo', 'circle-opacity', ['case', ['get', 'sel'], 1, 0.9])
      m.setPaintProperty('d-halo', 'circle-color', ['case', ['get', 'sel'], '#ff2d55', '#1b1b24'])
      m.setPaintProperty('d-n', 'text-color', '#ffffff')
      m.setLayoutProperty('d-label', 'text-offset', [0, 1.3])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, ready, items, shapes])

  return <div className={className} ref={box} />
}
