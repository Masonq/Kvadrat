import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, Map as MLMap, MapLayerMouseEvent, MapMouseEvent } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'

maplibregl.setWorkerUrl(workerUrl)
import { AnimatePresence, motion } from 'motion/react'
import { IconPencil, IconTrash, IconX } from '@tabler/icons-react'
import { api, type Card, type Filters } from '../api'
import { useStore } from '../store'
import { Link } from 'react-router-dom'
import { HeartBtn } from './ListingCard'
import { ago, priceParts, roomsLabel } from '../format'

export const STYLES = {
  dark: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
  light: 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json',
}
export const FONT = ['Montserrat SemiBold', 'Open Sans Bold', 'Noto Sans Regular']
const CENTER: Record<string, [number, number]> = { beograd: [20.4489, 44.8076], 'novi-sad': [19.8335, 45.2551] }

function shortPrice(p: number | null) {
  if (p == null) return '—'
  if (p >= 1_000_000) return `€${(p / 1_000_000).toFixed(p >= 10_000_000 ? 0 : 1)}M`
  if (p >= 10_000) return `€${Math.round(p / 1000)}k`
  return `€${Math.round(p).toLocaleString('de-DE')}`
}

function pillImage(fill: string, stroke: string) {
  const s = 2
  const w = 40, h = 28, r = 14
  const c = document.createElement('canvas')
  c.width = w * s; c.height = h * s
  const g = c.getContext('2d')!
  g.scale(s, s)
  g.beginPath(); g.roundRect(1, 1, w - 2, h - 2, r - 1)
  g.fillStyle = fill; g.fill()
  g.lineWidth = 1.2; g.strokeStyle = stroke; g.stroke()
  return { width: w * s, height: h * s, data: new Uint8Array(g.getImageData(0, 0, w * s, h * s).data.buffer) }
}

export function MapView({ f, onPolygon, interactive = true, single, theme = 'dark', accent = '#ff2d55', onSelect, controls = true }: {
  f: Filters
  onPolygon?: (p: [number, number][]) => void
  interactive?: boolean
  single?: { lat: number; lng: number; exact: boolean }
  theme?: 'dark' | 'light'
  accent?: string
  onSelect?: (c: Card | null) => void
  controls?: boolean
}) {
  const { t } = useStore()
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MLMap | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const [sel, setSel] = useState<Card | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const fitted = useRef('')

  // init
  useEffect(() => {
    if (!box.current) return
    const m = new maplibregl.Map({
      container: box.current, style: STYLES[theme],
      center: single ? [single.lng, single.lat] : CENTER[f.city], zoom: single ? 14.5 : 11.6,
      attributionControl: { compact: true }, interactive, dragRotate: false, pitchWithRotate: false,
    })
    m.touchZoomRotate.disableRotation()
    if (interactive && controls) m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right')
    m.on('load', () => {
      m.addImage('pill', pillImage('#ffffff', theme === 'light' ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.25)'), { pixelRatio: 2, stretchX: [[28, 52]], stretchY: [[26, 30]], content: [16, 8, 64, 48] })
      m.addImage('pill-good', pillImage('#3ddc97', 'rgba(0,0,0,0.25)'), { pixelRatio: 2, stretchX: [[28, 52]], stretchY: [[26, 30]], content: [16, 8, 64, 48] })
      m.addImage('pill-sel', pillImage(accent, '#ffffff'), { pixelRatio: 2, stretchX: [[28, 52]], stretchY: [[26, 30]], content: [16, 8, 64, 48] })
      m.addSource('poly', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      m.addLayer({ id: 'poly-fill', type: 'fill', source: 'poly', paint: { 'fill-color': accent, 'fill-opacity': 0.12 } })
      m.addLayer({ id: 'poly-line', type: 'line', source: 'poly', paint: { 'line-color': accent, 'line-width': 2, 'line-dasharray': [2, 1.5] } })
      if (single) {
        m.addSource('one', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [single.lng, single.lat] } } })
        if (single.exact) {
          m.addLayer({ id: 'one-halo', type: 'circle', source: 'one', paint: { 'circle-radius': 22, 'circle-color': accent, 'circle-opacity': 0.25 } })
          m.addLayer({ id: 'one', type: 'circle', source: 'one', paint: { 'circle-radius': 8, 'circle-color': '#fff', 'circle-stroke-color': accent, 'circle-stroke-width': 4 } })
        } else {
          m.addLayer({ id: 'one-area', type: 'circle', source: 'one', paint: { 'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 12, 12, 14.5, 60, 17, 340], 'circle-color': accent, 'circle-opacity': 0.16, 'circle-stroke-color': accent, 'circle-stroke-opacity': 0.7, 'circle-stroke-width': 1.5 } })
        }
        setLoaded(true)
        return
      }
      m.addSource('pts', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, cluster: true, clusterRadius: 44, clusterMaxZoom: 14 })
      m.addLayer({ id: 'cl', type: 'circle', source: 'pts', filter: ['has', 'point_count'],
        paint: { 'circle-color': accent, 'circle-opacity': 0.92, 'circle-stroke-color': accent, 'circle-stroke-opacity': 0.28, 'circle-stroke-width': 8,
          'circle-radius': ['step', ['get', 'point_count'], 16, 20, 20, 100, 25, 500, 31] } })
      m.addLayer({ id: 'cl-n', type: 'symbol', source: 'pts', filter: ['has', 'point_count'],
        layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': FONT, 'text-size': 13 }, paint: { 'text-color': '#fff' } })
      m.addLayer({ id: 'pt', type: 'symbol', source: 'pts', filter: ['!', ['has', 'point_count']],
        layout: { 'icon-image': ['case', ['get', 'good'], 'pill-good', 'pill'], 'icon-text-fit': 'both', 'icon-text-fit-padding': [4, 9, 4, 9],
          'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': 12.5, 'icon-allow-overlap': true, 'text-allow-overlap': true,
          'symbol-sort-key': ['get', 'rank'] },
        paint: { 'text-color': '#0a0a0f' } })
      m.addLayer({ id: 'pt-sel', type: 'symbol', source: 'pts', filter: ['==', ['get', 'id'], -1],
        layout: { 'icon-image': 'pill-sel', 'icon-text-fit': 'both', 'icon-text-fit-padding': [5, 11, 5, 11], 'text-field': ['get', 'label'],
          'text-font': FONT, 'text-size': 14, 'icon-allow-overlap': true, 'text-allow-overlap': true },
        paint: { 'text-color': '#fff' } })
      m.on('click', 'cl', async (e: MapLayerMouseEvent) => {
        const feat = e.features![0]
        const z = await (m.getSource('pts') as GeoJSONSource).getClusterExpansionZoom(feat.properties!.cluster_id)
        m.easeTo({ center: (feat.geometry as any).coordinates, zoom: z + 0.3, duration: 600 })
      })
      m.on('click', 'pt', async (e: MapLayerMouseEvent) => {
        const id = e.features![0].properties!.id as number
        m.setFilter('pt-sel', ['==', ['get', 'id'], id])
        const r = await api<{ items: Card[] }>('/api/listings/batch', { body: { ids: [id] } })
        if (onSelect) onSelect(r.items[0] || null)
        else setSel(r.items[0] || null)
      })
      m.on('click', (e: MapMouseEvent) => {
        if (!m.queryRenderedFeatures(e.point, { layers: ['pt', 'cl'] }).length) { setSel(null); onSelect?.(null); m.setFilter('pt-sel', ['==', ['get', 'id'], -1]) }
      })
      for (const l of ['pt', 'cl']) {
        m.on('mouseenter', l, () => { m.getCanvas().style.cursor = 'pointer' })
        m.on('mouseleave', l, () => { m.getCanvas().style.cursor = '' })
      }
      setLoaded(true)
    })
    map.current = m
    const ro = new ResizeObserver(() => m.resize())
    ro.observe(box.current)
    return () => { ro.disconnect(); m.remove(); map.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // polygon layer
  useEffect(() => {
    const m = map.current
    if (!m || !loaded) return
    const src = m.getSource('poly') as GeoJSONSource | undefined
    src?.setData(f.polygon.length >= 3
      ? { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...f.polygon, f.polygon[0]]] } }
      : { type: 'FeatureCollection', features: [] })
    if (f.polygon.length >= 3) {
      const b = new maplibregl.LngLatBounds()
      f.polygon.forEach((p) => b.extend(p))
      m.fitBounds(b, { padding: { top: 120, bottom: 140, left: 40, right: 40 }, maxZoom: 15, duration: 700 })
      fitted.current = `${f.city}|${f.districts.join()}|${f.polygon.length}`
    }
  }, [f.polygon, loaded])

  // data
  const key = JSON.stringify(f)
  useEffect(() => {
    const m = map.current
    if (!m || !loaded || single) return
    const ac = new AbortController()
    api<{ points: [number, number, number, number | null, number | null, boolean, number | null][] }>('/api/map', { body: { filters: f }, signal: ac.signal })
      .then(({ points }) => {
        const features = points.map(([id, lng, lat, price, delta], i) => ({
          type: 'Feature' as const,
          properties: { id, label: shortPrice(price), good: delta != null && delta <= -7, rank: i },
          geometry: { type: 'Point' as const, coordinates: [lng, lat] },
        }))
        ;(m.getSource('pts') as GeoJSONSource).setData({ type: 'FeatureCollection', features })
        const fk = `${f.city}|${f.districts.join()}|${f.polygon.length}`
        if (fitted.current !== fk && features.length) {
          fitted.current = fk
          if (f.districts.length || f.polygon.length) {
            const b = new maplibregl.LngLatBounds()
            features.forEach((x) => b.extend(x.geometry.coordinates as [number, number]))
            m.fitBounds(b, { padding: 60, maxZoom: 14.5, duration: 800 })
          } else m.easeTo({ center: CENTER[f.city], zoom: 11.6, duration: 800 })
        }
      }).catch(() => {})
    return () => ac.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, loaded])

  // lasso drawing
  useEffect(() => {
    if (!drawing || !canvas.current || !map.current) return
    const cv = canvas.current
    const r = cv.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1
    cv.width = r.width * dpr; cv.height = r.height * dpr
    const g = cv.getContext('2d')!
    g.scale(dpr, dpr)
    let pts: [number, number][] = []
    let down = false
    let pid = -1 // only the first finger draws; a second finger (pinch) is ignored
    const m = map.current
    // freeze the map while drawing so gestures don't fight the lasso; hide the previous zone
    m.dragPan.disable(); m.touchZoomRotate.disable(); m.scrollZoom.disable(); m.doubleClickZoom.disable()
    for (const l of ['poly-fill', 'poly-line']) if (m.getLayer(l)) m.setLayoutProperty(l, 'visibility', 'none')
    const pos = (e: PointerEvent): [number, number] => [e.clientX - r.left, e.clientY - r.top]
    // smooth stroke: quadratic curves through midpoints, soft fill, glowing line, start dot that pulses when you're close to it
    const path = (closed: boolean) => {
      g.beginPath()
      g.moveTo(pts[0][0], pts[0][1])
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2
        g.quadraticCurveTo(pts[i][0], pts[i][1], mx, my)
      }
      const l = pts[pts.length - 1]
      g.lineTo(l[0], l[1])
      if (closed) g.closePath()
    }
    const redraw = () => {
      g.clearRect(0, 0, r.width, r.height)
      if (pts.length < 2) return
      const l = pts[pts.length - 1], s0 = pts[0]
      const near = pts.length > 12 && Math.hypot(l[0] - s0[0], l[1] - s0[1]) < 40
      path(true)
      g.fillStyle = near ? 'rgba(255,45,85,.22)' : 'rgba(255,45,85,.1)'; g.fill()
      path(false)
      g.lineCap = 'round'; g.lineJoin = 'round'
      g.shadowColor = 'rgba(255,45,85,.9)'; g.shadowBlur = 14
      g.lineWidth = 4; g.strokeStyle = '#ff2d55'; g.stroke()
      g.shadowBlur = 0; g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,.85)'; g.stroke()
      // closing hint
      g.setLineDash([4, 6]); g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,.35)'
      g.beginPath(); g.moveTo(l[0], l[1]); g.lineTo(s0[0], s0[1]); g.stroke(); g.setLineDash([])
      g.fillStyle = '#fff'; g.beginPath(); g.arc(s0[0], s0[1], near ? 8 : 5, 0, Math.PI * 2); g.fill()
      g.fillStyle = '#ff2d55'; g.beginPath(); g.arc(s0[0], s0[1], near ? 4 : 2.5, 0, Math.PI * 2); g.fill()
      g.fillStyle = '#fff'; g.beginPath(); g.arc(l[0], l[1], 6, 0, Math.PI * 2); g.fill()
    }
    /** Chaikin corner-cutting: turns a jittery finger trace into a smooth, round zone. */
    const smooth = (ps: [number, number][], n = 2) => {
      let a = ps
      for (let k = 0; k < n; k++) {
        const b: [number, number][] = []
        for (let i = 0; i < a.length; i++) {
          const p = a[i], q = a[(i + 1) % a.length]
          b.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75])
        }
        a = b
      }
      return a
    }
    const pd = (e: PointerEvent) => { if (down) return; down = true; pid = e.pointerId; pts = [pos(e)]; cv.setPointerCapture(e.pointerId) }
    const pm = (e: PointerEvent) => { if (!down || e.pointerId !== pid) return; const p = pos(e); const l = pts[pts.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 3) { pts.push(p); requestAnimationFrame(redraw) } }
    const pu = (e: PointerEvent) => {
      if (!down || e.pointerId !== pid) return
      down = false
      if (pts.length > 6) {
        const step = Math.max(1, Math.floor(pts.length / 40))
        const sm = smooth(pts.filter((_, i) => i % step === 0), 2)
        const poly = sm.map(([x, y]) => {
          const ll = map.current!.unproject([x, y])
          return [Number(ll.lng.toFixed(5)), Number(ll.lat.toFixed(5))] as [number, number]
        })
        onPolygon?.(poly)
        setDrawing(false)
      } else {
        // too short to be a zone: clear and let the user draw again
        pts = []; redraw(); g.clearRect(0, 0, r.width, r.height)
      }
    }
    cv.addEventListener('pointerdown', pd); cv.addEventListener('pointermove', pm); cv.addEventListener('pointerup', pu); cv.addEventListener('pointercancel', pu)
    return () => {
      cv.removeEventListener('pointerdown', pd); cv.removeEventListener('pointermove', pm); cv.removeEventListener('pointerup', pu); cv.removeEventListener('pointercancel', pu)
      m.dragPan.enable(); m.touchZoomRotate.enable(); m.touchZoomRotate.disableRotation(); m.scrollZoom.enable(); m.doubleClickZoom.enable()
      for (const l of ['poly-fill', 'poly-line']) if (m.getLayer(l)) m.setLayoutProperty(l, 'visibility', 'visible')
    }
  }, [drawing, onPolygon])

  return (
    <div className={`map-wrap ${sel ? 'has-sel' : ''}`}>
      <div ref={box} className="map" />
      {interactive && !single && onPolygon && (
        <div className="map-tools">
          {!drawing && (
            <button className="chip" onClick={() => { setSel(null); setDrawing(true) }}><IconPencil size={16} />{t.draw}</button>
          )}
          {!drawing && f.polygon.length > 0 && (
            <button className="chip" onClick={() => onPolygon([])}><IconTrash size={16} />{t.draw_clear}</button>
          )}
        </div>
      )}
      {drawing && (
        <>
          <canvas ref={canvas} className="draw-canvas" style={{ width: '100%', height: '100%' }} />
          <motion.div className="draw-bar" initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }}>
            <motion.span className="draw-bar-ic" animate={{ rotate: [0, -12, 12, 0] }} transition={{ duration: 1.6, repeat: Infinity }}><IconPencil size={17} /></motion.span>
            <span className="draw-bar-t">{t.draw_hint}</span>
            <button className="draw-bar-x" onClick={() => setDrawing(false)} aria-label={t.close}><IconX size={18} /></button>
          </motion.div>
        </>
      )}
      <AnimatePresence>
        {sel && (
          <motion.div className="map-popup" initial={{ opacity: 0, y: 30, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}>
            <PopupCard c={sel} onClose={() => { setSel(null); map.current?.setFilter('pt-sel', ['==', ['get', 'id'], -1]) }} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function PopupCard({ c, onClose }: { c: Card; onClose: () => void }) {
  const { t } = useStore()
  const { main, per } = priceParts(c.price, c.deal, t)
  return (
    <div className="glass popup-card">
      <Link to={`/l/${c.id}`} className="popup-link">
        {c.photos[0] ? <img src={c.photos[0]} alt="" referrerPolicy="no-referrer" /> : <div className="skeleton" />}
        <div className="popup-text">
          <div className="p tnum">{main}{per && <small> {per}</small>}</div>
          <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>{[c.district, c.m2 ? `${c.m2} ${t.m2}` : null].filter(Boolean).join(' · ')}</div>
          <div className="dim" style={{ fontSize: 12, marginTop: 4 }}>{[roomsLabel(c.rooms, t), ago(c.posted_at, t)].filter(Boolean).join(' · ')}</div>
        </div>
      </Link>
      <div className="popup-actions">
        <HeartBtn id={c.id} size={17} />
        <button className="heart" onClick={onClose} aria-label="close"><IconX size={16} /></button>
      </div>
    </div>
  )
}
