import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, Map as MLMap, MapLayerMouseEvent, MapMouseEvent } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { AnimatePresence, motion } from 'motion/react'
import { IconCurrentLocation, IconMinus, IconArrowBackUp, IconPencil, IconPlus, IconTrash } from '@tabler/icons-react'
import { api, zonesOf, type Card, type Filters } from './api'
import { between, free, recognise, type P, type Shape } from './shape'
import { EASE } from './Sheet'
import { district as ruName, money, num, toCur, comma } from './lib'

maplibregl.setWorkerUrl(workerUrl)

const FONT = ['Montserrat SemiBold', 'Open Sans Bold', 'Noto Sans Regular']
const CENTER: Record<string, [number, number]> = { beograd: [20.463, 44.804], 'novi-sad': [19.8335, 45.2551] }
const ACC = '#AF3A22', INK = '#14191D', MINT = '#1D6A4A'

const MAX = 6      // outlined places at once
const zoneData = (l: P[][]): any => ({ type: 'FeatureCollection', features: l.map((z) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...z, z[0]]] } })) })
const none: any = { type: 'FeatureCollection', features: [] }

// the same calm colours as the drawn map of the home page (LIGHT in kmap.js)
let STYLE: Promise<any> | null = null
function style() {
  return (STYLE ??= fetch('https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json').then((r) => r.json()).then((st) => {
    for (const l of st.layers) {
      const p = (l.paint ||= {}), id: string = l.id
      const set = (k: string, v: string) => { if (k in p) p[k] = v }
      if (l.type === 'background') p['background-color'] = '#F6F4F0'
      if (/^(landcover|park|landuse$)/.test(id)) p['fill-color'] = '#DCE9D5'
      if (id === 'landuse_residential') p['fill-color'] = '#F6F4F0'
      if (id === 'water') p['fill-color'] = '#B9D6E4'
      if (id === 'water_shadow') p['fill-color'] = '#AECEDD'
      if (id === 'waterway') p['line-color'] = '#B9D6E4'
      if (/_case/.test(id)) set('line-color', '#DAD5CC')
      if (/(minor|service|sec)_fill/.test(id)) set('line-color', '#FFFFFF')
      if (/pri_fill/.test(id)) set('line-color', '#FFFFFF')
      if (/(trunk|mot)_fill/.test(id)) set('line-color', '#FFF3DC')
      if (/rail/.test(id)) set('line-color', '#CFCAC2')
      if (/_path/.test(id)) set('line-color', '#DDD8CF')
      if (id === 'building') p['fill-color'] = '#EBE7E0'
      if (id === 'building-top') { p['fill-color'] = '#EBE7E0'; p['fill-outline-color'] = '#DDD8CF' }
      if (/^(place|roadname|housenumber)/.test(id)) { set('text-color', /^place/.test(id) ? '#4A5259' : '#757069'); set('text-halo-color', 'rgba(255,255,255,.92)') }
    }
    return st
  }).catch((e) => { STYLE = null; throw e }))
}

// real borders of the districts; a city without them falls back to the middle of its points
const EDGES = new Map<string, Promise<any>>()
export const edges = (city: string): Promise<any> => {
  if (!EDGES.has(city)) EDGES.set(city, api(`/api/districts/${city}`).catch(() => { EDGES.delete(city); return none }))
  return EDGES.get(city)!
}
const glide = (t: number) => 1 - (1 - t) ** 3      // quick start, soft stop
const FLING = { linearity: 0.3, easing: (t: number) => t * (2 - t), deceleration: 2100, maxSpeed: 1600 }      // goes on with the speed of the finger
const FAR = 12.2      // farther: whole districts, closer: houses

function short(p: number | null) {
  if (p == null) return '?'
  const v = toCur(p), one = (x: number) => comma(Math.round(x * 10) / 10)
  if (money.cur === 'rsd') return v >= 1e6 ? `${one(v / 1e6)} млн` : `${Math.round(v / 1000)} тыс`
  return v >= 1e6 ? `${one(v / 1e6)} млн €` : v >= 1e4 ? `${Math.round(v / 1000)} тыс €` : `${num(v)} €`
}

/** A stretchable label with a soft shadow. */
function pill(m: MLMap, name: string, fill: string) {
  const s = 2, w = 56, h = 44, r = 15, c = document.createElement('canvas')
  c.width = w * s; c.height = h * s
  const g = c.getContext('2d')!
  g.scale(s, s)
  g.shadowColor = 'rgba(16,24,30,.24)'; g.shadowBlur = 7 * s; g.shadowOffsetY = 2 * s
  g.beginPath(); g.roundRect(8, 7, w - 16, 30, r); g.fillStyle = fill; g.fill()
  m.addImage(name, { width: w * s, height: h * s, data: new Uint8Array(g.getImageData(0, 0, w * s, h * s).data.buffer) },
    { pixelRatio: s, stretchX: [[24 * s, 32 * s]], stretchY: [[21 * s, 23 * s]], content: [18 * s, 13 * s, 38 * s, 31 * s] })
}

export interface Pick { ids: number[]; title?: string; note?: string }

/** A map with prices. Flats without a known house are not scattered around at random: they sit in one label of their district. */
export function MapView({ f, onZones, onPick, onCount, picked, hover, zoomTo, single, still, wheel }: {
  f: Filters
  onZones?: (l: P[][]) => void
  onPick?: (p: Pick | null) => void
  onCount?: (visible: number, all: number, vague: number[]) => void
  picked?: number | null
  hover?: Card | null      // the card under the mouse: its price lights up, the map stays where it is
  zoomTo?: Card | null     // the card a finger has turned to: the map comes close enough to see its price
  single?: { lat: number; lng: number; exact: boolean; district?: string | null; price?: number | null }     // district: only the district is known
  still?: boolean
  wheel?: boolean      // the mouse wheel zooms; elsewhere it scrolls the page and the buttons zoom
}) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MLMap | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [bad, setBad] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const now = useRef(false), quiet = useRef(false)      // quiet: two fingers lead the map, the counting waits until they stop
  now.current = drawing
  const canvas = useRef<HTMLCanvasElement>(null)
  const fitted = useRef('')
  const zones = zonesOf(f), zkey = JSON.stringify(zones), fk = `${f.city}|${f.deal}|${f.districts.join()}|${zkey}`
  const cb = useRef({ onPick, onCount, onZones, zones })
  cb.current = { onPick, onCount, onZones, zones }
  const vague = useRef<number[]>([])
  const pts = useRef<{ xy: [number, number]; n: number }[]>([])
  const count = () => {
    const m = map.current
    if (!m || quiet.current) return
    const b = m.getBounds()
    cb.current.onCount?.(pts.current.reduce((a, p) => a + (b.contains(p.xy) ? p.n : 0), 0), pts.current.reduce((a, p) => a + p.n, 0), vague.current)
  }

  useEffect(() => {
    let live = true, m: MLMap | null = null, ro: ResizeObserver | null = null
    style().then((st) => {
      if (!live || !box.current) return
      m = new maplibregl.Map({
        container: box.current, style: st, scrollZoom: !!wheel, center: single ? [single.lng, single.lat] : CENTER[f.city], zoom: single ? (single.exact ? 15.2 : 14.4) : 11.15, minZoom: 9.5, maxZoom: 18.5,
        attributionControl: false, interactive: !still, dragRotate: false, pitchWithRotate: false,
        // a phone screen has 3 points per pixel: drawing 2 looks the same and moves twice as light; old tiles stay until the new ones are ready
        pixelRatio: Math.min(devicePixelRatio || 1, 2), renderWorldCopies: false, cancelPendingTileRequestsWhileZooming: false, fadeDuration: 220,
      })
      map.current = m
      m.touchZoomRotate.disableRotation()
      if (!still) m.dragPan.enable(FLING)
      const M = m
      m.on('load', () => {
        M.addSource('poly', { type: 'geojson', data: none })
        M.addLayer({ id: 'poly-fill', type: 'fill', source: 'poly', paint: { 'fill-color': ACC, 'fill-opacity': 0.1 } })
        M.addLayer({ id: 'poly-line', type: 'line', source: 'poly', layout: { 'line-join': 'round' }, paint: { 'line-color': ACC, 'line-width': 3 } })
        if (single) {
          const tag = single.price
          const pin = (xy: [number, number], area: boolean) => {
            const el = document.createElement('div')
            el.className = `pin${area ? ' area' : ''}`; el.innerHTML = `<span>${tag ? short(tag) : ''}</span>`
            new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat(xy).addTo(M)
          }
          setLoaded(true)
          if (single.district) {
            edges(f.city).then((fc) => {
              if (!live) return
              const ft = fc.features.find((x: any) => x.properties.name === single.district)
              if (!ft) { pin([single.lng, single.lat], true); return }
              ;(M.getSource('poly') as GeoJSONSource).setData(ft)
              const b = new maplibregl.LngLatBounds(), walk = (c: any): void => { if (typeof c[0] === 'number') b.extend(c as [number, number]); else c.forEach(walk) }
              walk(ft.geometry.coordinates)
              M.fitBounds(b, { padding: 22, duration: 0 })
              pin(ft.properties.label, true)
            })
            return
          }
          if (!single.exact) {
            M.addSource('one', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [single.lng, single.lat] } } })
            M.addLayer({ id: 'one', type: 'circle', source: 'one', paint: { 'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 11, 10, 14.4, 60, 17, 360], 'circle-color': ACC, 'circle-opacity': 0.16, 'circle-stroke-color': ACC, 'circle-stroke-opacity': 0.6, 'circle-stroke-width': 2 } })
          }
          pin([single.lng, single.lat], !single.exact)
          return
        }
        pill(M, 'pill', '#FFFFFF'); pill(M, 'pill-on', ACC); pill(M, 'pill-area', MINT)
        M.addSource('pts', { type: 'geojson', data: none, cluster: true, clusterRadius: 48, clusterMaxZoom: 17 })
        M.addSource('edges', { type: 'geojson', data: none })
        M.addLayer({ id: 'edge', type: 'line', source: 'edges', layout: { 'line-join': 'round' }, paint: { 'line-color': '#A9B2B8', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 14, 2.2], 'line-opacity': 0.75, 'line-dasharray': [3, 2] } })
        M.addSource('areas', { type: 'geojson', data: none })
        M.addSource('on', { type: 'geojson', data: none })
        M.addLayer({ id: 'cl', type: 'circle', source: 'pts', filter: ['has', 'point_count'],
          paint: { 'circle-color': ACC, 'circle-stroke-color': '#fff', 'circle-stroke-width': 3, 'circle-radius': ['step', ['get', 'point_count'], 17, 10, 20, 40, 24, 120, 29] } })
        M.addLayer({ id: 'cl-n', type: 'symbol', source: 'pts', filter: ['has', 'point_count'],
          layout: { 'text-field': ['to-string', ['get', 'point_count']], 'text-font': FONT, 'text-size': 14, 'text-allow-overlap': true, 'text-padding': 14 }, paint: { 'text-color': '#fff' } })
        // a price that has no room becomes a dot instead of lying on top of its neighbour
        M.addLayer({ id: 'dot', type: 'circle', source: 'pts', filter: ['!', ['has', 'point_count']], paint: { 'circle-radius': 6, 'circle-color': ACC, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } })
        const label = (id: string, source: string, img: string, color: string, over: boolean, size = 13.5) => M.addLayer({ id, type: 'symbol', source, ...(source === 'pts' ? { filter: ['!', ['has', 'point_count']] as any } : {}),
          layout: { 'icon-image': img, 'icon-text-fit': 'both', 'icon-text-fit-padding': [1, 3, 1, 3], 'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': size, 'text-max-width': 30, 'icon-allow-overlap': over, 'text-allow-overlap': over, 'icon-padding': 0, 'symbol-sort-key': ['get', 'rank'] },
          paint: { 'text-color': color } })
        // from afar every district shows all its flats; closer, the ones without an address keep standing in their district
        const step = (id: string, img: string, color: string, field: any, size: number) => {
          label(id, 'areas', img, color, true, size)
          M.setLayoutProperty(id, 'text-field', field); M.setLayoutProperty(id, 'text-justify', 'center')
          M.setLayoutProperty(id, 'text-variable-anchor', ['center', 'bottom', 'top', 'left', 'right']); M.setLayoutProperty(id, 'text-radial-offset', 1.8)
        }
        step('all', 'pill', INK, ['format', ['get', 'name'], { 'font-scale': 0.86 }, '\n', {}, ['to-string', ['get', 'all']], { 'text-color': ACC, 'font-scale': 1.15 }], 14)
        step('area', 'pill-area', '#fff', ['concat', ['get', 'name'], ': ещё ', ['to-string', ['get', 'n']]], 13)
        // the green label looks for a free place around the middle of its district, first close, then a little farther
        const ring = (r: number) => (['bottom', 'top', 'left', 'right', 'bottom-left', 'bottom-right', 'top-left', 'top-right'] as const).flatMap((k) => [k, [k.includes('left') ? r : k.includes('right') ? -r : 0, k.includes('top') ? r : k.includes('bottom') ? -r : 0]])
        M.setLayoutProperty('area', 'text-variable-anchor-offset', ['center', [0, 0], ...ring(1.6), ...ring(3.4), ...ring(5.2)] as any)
        M.setFilter('area', ['>', ['get', 'n'], 0])
        M.moveLayer('area', 'cl-n')
        label('pt', 'pts', 'pill', INK, false)
        M.moveLayer('cl-n')      // numbers take their place first: a price never covers a circle, it becomes a dot
        label('on', 'on', 'pill-on', '#fff', true, 15)
        // districts give way to houses with a short fade, and never lie on top of each other
        const near = ['area', 'cl', 'cl-n', 'dot', 'pt', 'on'], paint = (l: string) => (l === 'cl' || l === 'dot' ? ['circle-opacity', 'circle-stroke-opacity'] : ['icon-opacity', 'text-opacity']) as any[]
        for (const l of ['all', ...near]) for (const k of paint(l)) M.setPaintProperty(l, `${k}-transition` as any, { duration: 260, delay: 0 })
        let far: boolean | null = null, hide = 0
        const swap = () => {
          const now = M.getZoom() < FAR
          if (now === far) return
          const first = far === null, on = now ? ['all'] : near, off = now ? near : ['all']
          far = now
          clearTimeout(hide)
          for (const l of on) { M.setLayoutProperty(l, 'visibility', 'visible'); for (const k of paint(l)) M.setPaintProperty(l, k, 1) }
          for (const l of off) for (const k of paint(l)) M.setPaintProperty(l, k, 0)
          const gone = () => { if (live) for (const l of off) M.setLayoutProperty(l, 'visibility', 'none') }
          if (first) gone(); else hide = window.setTimeout(gone, 280)
        }
        swap()
        M.on('zoom', swap)
        M.on('click', 'all', (e: MapLayerMouseEvent) => { cb.current.onPick?.(null); M.easeTo({ center: (e.features![0].geometry as any).coordinates, zoom: 13.4, duration: 900, easing: glide }) })
        M.on('click', 'cl', async (e: MapLayerMouseEvent) => {
          const ft = e.features![0], src = M.getSource('pts') as GeoJSONSource, cid = ft.properties!.cluster_id
          const z = await src.getClusterExpansionZoom(cid), xy = (ft.geometry as any).coordinates
          if (z > 17 || M.getZoom() > 16.2) {
            const l = await src.getClusterLeaves(cid, 60, 0)
            cb.current.onPick?.({ ids: l.map((x) => x.properties!.id), title: 'В этом доме и рядом' })
            M.easeTo({ center: xy, duration: 500, easing: glide })
          } else M.easeTo({ center: xy, zoom: Math.max(z + 0.4, M.getZoom() + 1), duration: 700, easing: glide })
        })
        for (const l of ['pt', 'dot']) M.on('click', l, (e: MapLayerMouseEvent) => cb.current.onPick?.({ ids: [e.features![0].properties!.id] }))
        M.on('click', 'area', (e: MapLayerMouseEvent) => {
          const p = e.features![0].properties!
          cb.current.onPick?.({ ids: JSON.parse(p.ids), title: p.name, note: 'Адрес в этих объявлениях не указан, только район' })
        })
        M.on('click', (e: MapMouseEvent) => { if (!M.queryRenderedFeatures(e.point, { layers: ['pt', 'cl', 'dot', 'area', 'on', 'all'] }).length) cb.current.onPick?.(null) })
        for (const l of ['pt', 'cl', 'dot', 'area', 'all']) { M.on('mouseenter', l, () => { M.getCanvas().style.cursor = 'pointer' }); M.on('mouseleave', l, () => { M.getCanvas().style.cursor = '' }) }
        M.on('moveend', count)
        setLoaded(true)
      })
      ro = new ResizeObserver(() => M.resize())
      ro.observe(box.current)
    }).catch(() => live && setBad(true))
    return () => { live = false; ro?.disconnect(); m?.remove(); map.current = null; setLoaded(false) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // the outlined zone
  useEffect(() => {
    const m = map.current
    if (!m || !loaded || single) return
    ;(m.getSource('poly') as GeoJSONSource)?.setData(zoneData(zones))
    if (zones.length && !drawing) {      // while somebody draws, the map stays under the finger
      const b = new maplibregl.LngLatBounds()
      zones.flat().forEach((p) => b.extend(p))
      m.fitBounds(b, { padding: { top: 130, bottom: innerWidth < 900 ? 270 : 110, left: 36, right: 36 }, maxZoom: 15, duration: 900, easing: glide })
      fitted.current = fk
    }
  }, [zkey, loaded, drawing]) // eslint-disable-line react-hooks/exhaustive-deps

  // flats
  const key = JSON.stringify(f) + money.cur
  useEffect(() => {
    const m = map.current
    if (!m || !loaded || single) return
    const ac = new AbortController()
    api<{ points: [number, number, number, number | null, number | null, boolean, number | null, string | null][] }>('/api/map', { body: { filters: f }, signal: ac.signal }).then(async ({ points }) => {
      const fc = await edges(f.city)
      if (ac.signal.aborted) return
      ;(m.getSource('edges') as GeoJSONSource).setData(fc)
      const mid = new Map<string, [number, number]>(fc.features.map((x: any) => [x.properties.name, x.properties.label]))
      const at = (xy: [number, number], properties: any) => ({ type: 'Feature' as const, properties, geometry: { type: 'Point' as const, coordinates: xy } })
      const exact = points.filter((p) => p[5])
      vague.current = points.filter((p) => !p[5] && !p[7]).map((p) => p[0])
      const areas = new Map<string, { ids: number[]; all: number; x: number; y: number }>()
      for (const p of points) if (p[7]) {
        const o = areas.get(p[7]) || { ids: [], all: 0, x: 0, y: 0 }
        o.all++; o.x += p[1]; o.y += p[2]; if (!p[5]) o.ids.push(p[0]); areas.set(p[7], o)
      }
      const groups = [...areas].map(([k, a]) => ({ xy: mid.get(k) || ([a.x / a.all, a.y / a.all] as [number, number]), ids: a.ids, all: a.all, name: ruName(k) }))
      pts.current = [...exact.map((p) => ({ xy: [p[1], p[2]] as [number, number], n: 1 })), ...groups.map((g) => ({ xy: g.xy, n: g.ids.length }))]
      ;(m.getSource('pts') as GeoJSONSource).setData({ type: 'FeatureCollection', features: exact.map((p, i) => at([p[1], p[2]], { id: p[0], label: short(p[3]), rank: i })) })
      ;(m.getSource('areas') as GeoJSONSource).setData({ type: 'FeatureCollection', features: groups.map((g) => at(g.xy, { label: g.name, name: g.name, all: g.all, n: g.ids.length, ids: JSON.stringify(g.ids.slice(0, 200)), rank: -g.all })) })
      count()
      if (fitted.current !== fk && points.length && !zones.length && !now.current) {
        const first = !fitted.current
        fitted.current = fk
        if (f.districts.length) {
          const b = new maplibregl.LngLatBounds()
          pts.current.forEach((x) => b.extend(x.xy))
          m.fitBounds(b, { padding: { top: 150, bottom: 110, left: 60, right: 60 }, maxZoom: 14, duration: first ? 0 : 900, easing: glide })
        } else if (!first) m.easeTo({ center: CENTER[f.city], zoom: 11.15, duration: 900, easing: glide })
      }
    }).catch(() => {})
    return () => ac.abort()
  }, [key, loaded]) // eslint-disable-line react-hooks/exhaustive-deps

  // the chosen flat is lifted above the others
  useEffect(() => {
    const m = map.current
    if (!m || !loaded || single) return
    const src = m.getSource('on') as GeoJSONSource
    const light = (c?: Card) => {
      if (!c?.geo_exact || c.lat == null || c.lng == null) { src.setData(none); return false }
      src.setData({ type: 'Feature', properties: { label: short(c.price), rank: 0 }, geometry: { type: 'Point', coordinates: [c.lng, c.lat] } })
      return true
    }
    if (hover) { light(hover); return }
    if (!picked) { src.setData(none); return }
    if (zoomTo?.id === picked) { if (light(zoomTo)) m.easeTo({ center: [zoomTo.lng!, zoomTo.lat!], zoom: Math.max(m.getZoom(), 13.6), offset: [0, -60], duration: 600, easing: glide }); return }
    const ac = new AbortController()
    api<{ items: Card[] }>('/api/listings/batch', { body: { ids: [picked] }, signal: ac.signal }).then(({ items: [c] }) => { if (light(c)) m.easeTo({ center: [c.lng!, c.lat!], offset: [0, -60], duration: 600, easing: glide }) }).catch(() => {})
    return () => ac.abort()
  }, [picked, hover?.id, zoomTo?.id, loaded]) // eslint-disable-line react-hooks/exhaustive-deps

  // drawing with a finger, as in the iPhone's markup: rest at the end and the outline becomes a true circle, oval or rectangle
  useEffect(() => {
    const cv = canvas.current, m = map.current
    if (!drawing || !cv || !m) return
    const g = cv.getContext('2d')!, dpr = Math.min(devicePixelRatio || 1, 3)
    let r = cv.getBoundingClientRect(), pts: P[] = [], pid = -1, rest = 0, frame = 0, still: P = [0, 0], shape: Shape | null = null, busy = false
    const size = () => { r = cv.getBoundingClientRect(); cv.width = r.width * dpr; cv.height = r.height * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0) }
    size()
    const ro = new ResizeObserver(size)
    ro.observe(cv)
    // one finger belongs to the line
    m.dragPan.disable(); m.touchZoomRotate.disable(); m.scrollZoom.disable(); m.doubleClickZoom.disable()
    const pos = (e: PointerEvent): P => [e.clientX - r.left, e.clientY - r.top]
    const clear = () => g.clearRect(0, 0, r.width, r.height)
    const line = (l: P[], closed: number) => {
      clear()
      if (l.length < 2) return
      g.beginPath(); g.moveTo(...l[0])
      for (let i = 1; i < l.length - 1; i++) g.quadraticCurveTo(...l[i], (l[i][0] + l[i + 1][0]) / 2, (l[i][1] + l[i + 1][1]) / 2)
      g.lineTo(...l[l.length - 1])
      if (closed) { g.closePath(); g.globalAlpha = closed * 0.1; g.fillStyle = ACC; g.fill(); g.globalAlpha = 1 }
      g.lineCap = g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = ACC; g.stroke()
    }
    const glideTo = (s: Shape, then?: () => void) => {
      shape = s
      const at = between(pts, s.pts), t0 = performance.now(), ms = matchMedia('(prefers-reduced-motion:reduce)').matches ? 1 : 300
      const step = (now: number) => { const t = Math.min(1, Math.max(0, now - t0) / ms); line(at(glide(t)), t); if (t < 1) frame = requestAnimationFrame(step); else then?.() }
      cancelAnimationFrame(frame); frame = requestAnimationFrame(step)
    }
    const settle = () => { const s = recognise(pts); if (s.kind !== 'free') { navigator.vibrate?.(8); glideTo(s) } }
    const wait = (p: P) => { still = p; clearTimeout(rest); rest = window.setTimeout(settle, 380) }
    const done = () => {
      // the zone is on the map already when its line leaves the canvas
      const z = shape!.pts.map(([x, y]) => { const q = m.unproject([x, y]); return [Number(q.lng.toFixed(5)), Number(q.lat.toFixed(5))] as P })
      const all = [...cb.current.zones, z]
      ;(m.getSource('poly') as GeoJSONSource)?.setData(zoneData(all))
      cb.current.onZones?.(all)
      const t = window.setTimeout(() => { clear(); busy = false }, 90)
      ends.push(() => clearTimeout(t))
    }
    const ends: (() => void)[] = []
    const drop = () => { clearTimeout(rest); cancelAnimationFrame(frame); pid = -1; pts = []; shape = null; clear() }
    // two fingers move the map, as always; a line begun by the first of them is taken back
    const down2 = new Map<number, P>()
    let two: { at: maplibregl.LngLat; zoom: number; far: number } | null = null, moved = 0, trail: [number, P][] = []
    const span = () => { const [a, b] = [...down2.values()]; return { mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as P, far: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])) } }
    const hold = () => { const s = span(); two = { at: m.unproject(s.mid), zoom: m.getZoom(), far: s.far }; trail = [[performance.now(), s.mid]] }
    const follow = () => {
      moved = 0
      if (!two || down2.size < 2) return
      const s = span()
      m.jumpTo({ zoom: two.zoom + Math.log2(s.far / two.far) })
      const p = m.project(two.at)
      m.panBy([p.x - s.mid[0], p.y - s.mid[1]], { duration: 0 })
      trail = [...trail.slice(-5), [performance.now(), s.mid]]
    }
    const pinch = () => {
      if (busy && shape) { cancelAnimationFrame(frame); done() }      // a finished shape takes its place before the map goes
      else drop()
      m.stop(); quiet.current = true; hold()
    }
    const release = (e: PointerEvent) => {
      if (!down2.delete(e.pointerId) || !two) return
      if (down2.size > 1) { hold(); return }
      cancelAnimationFrame(moved); moved = 0
      if (quiet.current) {
        quiet.current = false
        const [t0, a] = trail[0], [t1, b] = trail[trail.length - 1], k = t1 > t0 && performance.now() - t1 < 60 ? 170 / (t1 - t0) : 0, by: P = [(a[0] - b[0]) * k, (a[1] - b[1]) * k]
        if (Math.hypot(...by) > 12) m.panBy(by, { duration: 520, easing: glide }); else count()
      }
      if (!down2.size) two = null      // the finger that is left draws nothing
    }
    const roll = (e: WheelEvent) => { e.preventDefault(); if (pid < 0 && !busy) m.easeTo({ zoom: m.getZoom() - Math.max(-60, Math.min(60, e.deltaY)) / 120, around: m.unproject([e.clientX - r.left, e.clientY - r.top]), duration: 140 }) }
    cv.addEventListener('wheel', roll, { passive: false })
    const down = (e: PointerEvent) => {
      if (e.button) return
      down2.set(e.pointerId, pos(e)); cv.setPointerCapture(e.pointerId)
      if (down2.size === 2) { pinch(); return }
      if (two || pid >= 0 || busy || cb.current.zones.length >= MAX) return
      m.stop(); drop(); pid = e.pointerId; pts = [pos(e)]; still = pts[0]
    }
    const move = (e: PointerEvent) => {
      if (down2.has(e.pointerId)) down2.set(e.pointerId, pos(e))
      if (two) { moved ||= requestAnimationFrame(follow); return }
      if (e.pointerId !== pid || shape) return
      for (const x of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = pos(x), l = pts[pts.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 2.5) pts.push(p) }
      const p = pos(e)
      if (Math.hypot(p[0] - still[0], p[1] - still[1]) > 7) wait(p)
      cancelAnimationFrame(frame); frame = requestAnimationFrame(() => line(pts, 0))
    }
    const up = (e: PointerEvent) => {
      release(e)
      if (e.pointerId !== pid) return
      clearTimeout(rest); pid = -1
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
      if (!shape && (pts.length < 8 || Math.max(...xs) - Math.min(...xs) < 24 || Math.max(...ys) - Math.min(...ys) < 24)) { drop(); return }      // a tap or a dash is no place
      busy = true
      glideTo(shape || free(pts), done)
    }
    const lost = (e: PointerEvent) => { release(e); if (e.pointerId === pid) drop() }
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', lost)
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawing(false) }
    addEventListener('keydown', esc)
    return () => {
      quiet.current = false; cancelAnimationFrame(moved); cv.removeEventListener('wheel', roll)
      ro.disconnect(); clearTimeout(rest); cancelAnimationFrame(frame); ends.forEach((f) => f()); removeEventListener('keydown', esc)
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', lost)
      if (map.current !== m) return      // the map itself is gone
      m.dragPan.enable(FLING); m.touchZoomRotate.enable(); m.touchZoomRotate.disableRotation(); if (wheel) m.scrollZoom.enable(); m.doubleClickZoom.enable()
    }
  }, [drawing]) // eslint-disable-line react-hooks/exhaustive-deps

  const zoom = (d: number) => map.current?.easeTo({ zoom: map.current.getZoom() + d, duration: 450, easing: glide })
  const [where, setWhere] = useState(false)
  const me = useRef<maplibregl.Marker | null>(null)
  const locate = () => {
    if (!navigator.geolocation) return
    setWhere(true)
    navigator.geolocation.getCurrentPosition((p) => {
      setWhere(false)
      const xy: [number, number] = [p.coords.longitude, p.coords.latitude], m = map.current
      if (!m) return
      const el = document.createElement('div'); el.className = 'me-dot'
      me.current?.remove(); me.current = new maplibregl.Marker({ element: el }).setLngLat(xy).addTo(m)
      m.easeTo({ center: xy, zoom: 14.5, duration: 900, easing: glide })
    }, () => setWhere(false), { enableHighAccuracy: true, timeout: 10000 })
  }
  return (
    <div className="map-wrap">
      <div ref={box} className="map" />
      {!loaded && !bad && <div className="map-load"><i className="spin" /></div>}
      {bad && <div className="map-load"><p>Карта не загрузилась. Проверьте интернет</p></div>}
      <span className="crdt">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>, <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a></span>
      {!still && !drawing && <div className="map-side">
        {onZones && zones.length < MAX && <button className="mapb" onClick={() => { onPick?.(null); setDrawing(true) }} aria-label="Обвести район"><IconPencil size={22} /></button>}
        {onZones && zones.length > 0 && <button className="mapb on" onClick={() => onZones([])} aria-label="Убрать обведённый район"><IconTrash size={22} /></button>}
        <button className="mapb" onClick={locate} aria-label="Где я"><IconCurrentLocation size={22} className={where ? 'beat' : ''} /></button>
        <div className="zm"><button onClick={() => zoom(1)} aria-label="Ближе"><IconPlus size={20} /></button><button onClick={() => zoom(-1)} aria-label="Дальше"><IconMinus size={20} /></button></div>
      </div>}
      {drawing && <canvas ref={canvas} className="draw-canvas" style={{ width: '100%', height: '100%' }} />}
      <AnimatePresence>{drawing && <motion.div className="draw-bar" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} transition={{ duration: 0.34, ease: EASE }}>
        <span>{zones.length >= MAX ? 'Больше мест не добавить' : zones.length ? 'Можно обвести ещё' : 'Обведите нужное место'}{!zones.length && <small>Удержите палец: станет ровно</small>}<small className="tch">Двумя пальцами двигайте карту</small></span>
        {zones.length > 0 && <button onClick={() => onZones?.(zones.slice(0, -1))} aria-label="Убрать последнее"><IconArrowBackUp size={22} /></button>}
        <button className="btn wh sm" onClick={() => setDrawing(false)}>{zones.length ? 'Готово' : 'Отменить'}</button></motion.div>}</AnimatePresence>
    </div>
  )
}
