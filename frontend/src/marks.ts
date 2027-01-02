import type { Map as MLMap } from 'maplibre-gl'

/* ---- prices and circles over the map ----
   The map library regroups its circles at once, on every whole zoom: a small movement of the fingers there makes them blink and the numbers
   lie on each other. Here the groups are ours: they come apart from their common centre and go back into it, the old number is gone before
   the new one appears, and the border between two groupings has a margin, so the same movement back and forth changes nothing. */

export interface Flat { id: number; lng: number; lat: number; label: string }
export interface Area { name: string; lng: number; lat: number; label: string; ids: number[] }
export type Hit = { kind: 'flat'; id: number } | { kind: 'group'; ids: number[]; lng: number; lat: number; opens: number | null } | { kind: 'area'; area: Area } | null

const ACC = '#AF3A22', INK = '#14191D', MINT = '#1D6A4A', FONT = "'Golos Text Variable',system-ui,sans-serif"
const LOW = 9, TOP = 17, NEAR = 50, MARGIN = 0.22      // levels of grouping; flats closer than NEAR pixels make a group
const MOVE = 360
const mx = (lng: number) => (lng + 180) / 360
const my = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)
const back = (x: number, y: number): [number, number] => [x * 360 - 180, (Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 360) / Math.PI - 90]
const size = (n: number) => (n < 10 ? 17 : n < 40 ? 20 : n < 120 ? 24 : 29)

interface Item { key: string; x: number; y: number; ids: number[]; label: string; rank: number }
/** All the groupings at once, from the closest to the farthest: every next one is made of the groups of the one before. */
function grow(flats: Flat[]): Item[][] {
  const out: Item[][] = []
  let l: Item[] = flats.map((f, i) => ({ key: `f${f.id}`, x: mx(f.lng), y: my(f.lat), ids: [f.id], label: f.label, rank: i }))
  for (let z = TOP; z >= LOW; z--) {
    const r = NEAR / (512 * 2 ** z), grid = new Map<string, number[]>(), cell = (v: number) => Math.floor(v / r), done = new Uint8Array(l.length), next: Item[] = []
    l.forEach((p, i) => { const k = `${cell(p.x)},${cell(p.y)}`, g = grid.get(k); if (g) g.push(i); else grid.set(k, [i]) })
    l.forEach((p, i) => {
      if (done[i]) return
      done[i] = 1
      let x = p.x * p.ids.length, y = p.y * p.ids.length, ids = p.ids
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const j of grid.get(`${cell(p.x) + a},${cell(p.y) + b}`) || []) {
        const q = l[j]
        if (done[j] || Math.hypot(q.x - p.x, q.y - p.y) > r) continue
        done[j] = 1; x += q.x * q.ids.length; y += q.y * q.ids.length; ids = ids.concat(q.ids)
      }
      next.push(ids.length === p.ids.length ? p : { key: `g${Math.min(...ids)}.${ids.length}`, x: x / ids.length, y: y / ids.length, ids, label: String(ids.length), rank: p.rank })
    })
    out[z] = l = next
  }
  return out
}

/** A value on its way: from, to, when it starts and how long it goes. */
class Way {
  a: number; b: number; t = 0; d = 1
  constructor(v: number) { this.a = this.b = v }
  at(now: number) { const k = (now - this.t) / this.d; return k >= 1 ? this.b : k <= 0 ? this.a : this.a + (this.b - this.a) * (1 - (1 - k) ** 3) }
  go(to: number, now: number, wait: number, d: number) { if (to === this.b) return; this.a = this.at(now); this.b = to; this.t = now + wait; this.d = d }
  get end() { return this.t + this.d }
}
/** a: the shape, n: what is written on it, p: a price or only its dot. */
interface Mark { it: Item; x: Way; y: Way; a: Way; n: Way; p: Way; dying: boolean }
interface Label { area: Area; x: number; y: number; w: number; dx: Way; dy: Way; a: Way; dying: boolean }
type Box = [number, number, number, number]

export class Marks {
  private cv = document.createElement('canvas')
  private g = this.cv.getContext('2d')!
  private dpr = Math.min(devicePixelRatio || 1, 3)
  private levels: Item[][] = []
  private level = 0
  private marks = new Map<string, Mark>()
  private labels = new Map<string, Label>()
  private seen = new Way(0)      // all of it: away while whole districts are shown
  private on: { x: number; y: number; label: string } | null = null
  private onA = new Way(0)
  private pics = new Map<string, HTMLCanvasElement>()
  private raf = 0
  private placed = 0
  private later = 0
  private calm = matchMedia('(prefers-reduced-motion:reduce)').matches

  private m: MLMap

  constructor(m: MLMap) {
    this.m = m
    Object.assign(this.cv.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' })
    this.cv.className = 'marks'
    m.getCanvasContainer().after(this.cv)
    m.on('render', this.draw); m.on('zoom', this.zoomed); m.on('moveend', this.place)
    document.fonts?.load(`600 14px ${FONT}`).then(() => { this.pics.clear(); this.labels.forEach((l) => { l.w = this.wide(l.area.label, 13) + 26 }); this.place() }).catch(() => {})
  }
  destroy() { cancelAnimationFrame(this.raf); clearTimeout(this.later); this.m.off('render', this.draw); this.m.off('zoom', this.zoomed); this.m.off('moveend', this.place); this.cv.remove() }

  set(flats: Flat[], areas: Area[]) {
    const now = performance.now()
    this.levels = grow(flats)
    this.regroup(this.want(), now)
    const names = new Set(areas.map((a) => a.name))
    for (const [k, l] of this.labels) if (!names.has(k)) { l.dying = true; l.a.go(0, now, 0, this.ms(160)) }
    for (const a of areas) {
      const l = this.labels.get(a.name), w = this.wide(a.label, 13) + 26
      if (l) { Object.assign(l, { area: a, x: mx(a.lng), y: my(a.lat), w, dying: false }); l.a.go(1, now, 0, this.ms(200)) } else {
        const n: Label = { area: a, x: mx(a.lng), y: my(a.lat), w, dx: new Way(0), dy: new Way(0), a: new Way(0), dying: false }
        n.a.go(1, now, 0, this.ms(260)); this.labels.set(a.name, n)
      }
    }
    this.place()
  }
  show(on: boolean) { this.seen.go(on ? 1 : 0, performance.now(), 0, this.ms(260)); this.wake() }
  pick(p: { lng: number; lat: number; label: string } | null) {
    if (p) this.on = { x: mx(p.lng), y: my(p.lat), label: p.label }
    this.onA.go(p ? 1 : 0, performance.now(), 0, this.ms(180)); this.wake()
  }

  private ms(v: number) { return this.calm ? 1 : v }
  private want() { const z = this.m.getZoom(), l = this.level; return !l || z > l + 1 + MARGIN || z < l - MARGIN ? Math.max(LOW, Math.min(TOP, Math.floor(z))) : l }
  private zoomed = () => {
    if (!this.levels.length) return
    const l = this.want(), now = performance.now()
    if (l !== this.level) { this.regroup(l, now); this.place() } else if (now - this.placed > 140) this.place()
  }

  private regroup(level: number, now: number) {
    const items = this.levels[level] || [], owner = new Map<number, Item>(), was = new Map<number, Mark>(), ms = (v: number) => this.ms(v)
    for (const i of items) for (const id of i.ids) owner.set(id, i)
    for (const m of this.marks.values()) if (!m.dying) for (const id of m.it.ids) was.set(id, m)
    this.level = level
    const live = new Set(items.map((i) => i.key))
    const starts = new Map<Mark, [number, number]>()
    for (const m of this.marks.values()) starts.set(m, [m.x.at(now), m.y.at(now)])
    for (const [k, m] of this.marks) {
      if (live.has(k)) continue
      const to = owner.get(m.it.ids[0]), joins = to && to.ids.length > m.it.ids.length
      if (m.dying) { if (joins) { m.x.go(to.x, now, 0, ms(MOVE)); m.y.go(to.y, now, 0, ms(MOVE)) } continue }
      m.dying = true
      m.n.go(0, now, 0, ms(90))
      if (joins) { m.x.go(to.x, now, 0, ms(MOVE)); m.y.go(to.y, now, 0, ms(MOVE)); m.a.go(0, now, ms(190), ms(150)) } else m.a.go(0, now, ms(60), ms(170))
    }
    for (const it of items) {
      let m = this.marks.get(it.key)
      const from = was.get(it.ids[0]), splits = from && from.it.ids.length > it.ids.length
      if (!m) {
        const [x, y] = splits ? starts.get(from)! : [it.x, it.y]
        m = { it, x: new Way(x), y: new Way(y), a: new Way(0), n: new Way(0), p: new Way(1), dying: false }
        this.marks.set(it.key, m)
        m.a.go(1, now, splits || !from ? 0 : ms(150), ms(splits ? 110 : 150))
        m.n.go(1, now, !from ? 0 : ms(splits ? 130 : 200), ms(160))
      } else if (m.dying) { m.dying = false; m.a.go(1, now, 0, ms(130)); m.n.go(1, now, ms(130), ms(160)) }
      m.it = it
      m.x.go(it.x, now, 0, ms(MOVE)); m.y.go(it.y, now, 0, ms(MOVE))
    }
  }

  /** A price without room becomes a dot, a green label looks for a free place around the middle of its district. What already stands keeps its place. */
  private place = () => {
    const now = this.placed = performance.now(), s = 512 * 2 ** this.m.getZoom(), grid = new Map<string, Box[]>(), C = 90
    const cells = (b: Box) => { const o: string[] = []; for (let x = Math.floor(b[0] / C); x <= Math.floor(b[2] / C); x++) for (let y = Math.floor(b[1] / C); y <= Math.floor(b[3] / C); y++) o.push(`${x},${y}`); return o }
    const free = (b: Box) => cells(b).every((k) => (grid.get(k) || []).every((q) => b[2] <= q[0] || b[0] >= q[2] || b[3] <= q[1] || b[1] >= q[3]))
    const take = (b: Box) => cells(b).forEach((k) => { const g = grid.get(k); if (g) g.push(b); else grid.set(k, [b]) })
    const box = (x: number, y: number, w: number, h: number, pad: number): Box => [x - w / 2 - pad, y - h / 2 - pad, x + w / 2 + pad, y + h / 2 + pad]
    clearTimeout(this.later)
    if (this.m.isMoving()) this.later = window.setTimeout(this.place, 200)      // the last of the movement
    const ones: Mark[] = []
    for (const m of this.marks.values()) {
      if (m.dying) continue
      const n = m.it.ids.length
      if (n > 1) { const r = size(n) * 2 + 4; take(box(m.it.x * s, m.it.y * s, r, r, 0)) } else ones.push(m)
    }
    ones.sort((a, b) => b.p.b - a.p.b || a.it.rank - b.it.rank)
    for (const m of ones) {
      const w = this.wide(m.it.label, 14) + 24, b = (pad: number) => box(m.it.x * s, m.it.y * s, w, 30, pad), ok = free(b(m.p.b ? -2 : 4))
      m.p.go(ok ? 1 : 0, now, 0, this.ms(180))
      if (ok) take(b(0))
    }
    for (const l of this.labels.values()) {
      if (l.dying) continue
      const X = l.x * s, Y = l.y * s, at = (dx: number, dy: number, pad: number) => box(X + dx, Y + dy, l.w, 30, pad)
      let dx = l.dx.b, dy = l.dy.b
      if (!free(at(dx, dy, l.a.a || l.a.at(now) ? 1 : 5))) {
        const spots: [number, number][] = [[0, 0]]
        for (const r of [22, 44, 68]) for (const [u, v] of [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) spots.push([u * (r + l.w / 2), v * (r + 15)])
        ;[dx, dy] = spots.find(([x, y]) => free(at(x, y, 5))) || [dx, dy]
      }
      l.dx.go(dx, now, 0, this.ms(MOVE)); l.dy.go(dy, now, 0, this.ms(MOVE))
      take(at(dx, dy, 0))
    }
    this.wake()
  }

  private wide(t: string, px: number) { this.g.font = `600 ${px}px ${FONT}`; return Math.ceil(this.g.measureText(t).width) }
  /** Everything is painted once and then only put on its place. */
  private pic(key: string, w: number, h: number, f: (g: CanvasRenderingContext2D) => void) {
    let c = this.pics.get(key)
    if (!c) {
      if (this.pics.size > 1500) this.pics.clear()
      c = document.createElement('canvas'); c.width = Math.ceil(w * this.dpr); c.height = Math.ceil(h * this.dpr)
      const g = c.getContext('2d')!
      g.scale(c.width / w, c.height / h); g.textAlign = 'center'; g.textBaseline = 'middle'
      f(g); this.pics.set(key, c)
    }
    return c
  }
  private put(c: HTMLCanvasElement, x: number, y: number, w: number, h: number, a: number) { if (a > 0.01) { this.g.globalAlpha = a; this.g.drawImage(c, x - w / 2, y - h / 2, w, h) } }
  private pill(t: string, fill: string, color: string, px: number, x: number, y: number, a: number) {
    const w = this.wide(t, px) + px * 1.8, h = px * 2.2, W = w + 20, H = h + 22
    this.put(this.pic(`${fill}${px}|${t}`, W, H, (g) => {
      g.shadowColor = 'rgba(16,24,30,.24)'; g.shadowBlur = 8 * this.dpr; g.shadowOffsetY = 2 * this.dpr
      g.beginPath(); g.roundRect(10, 10, w, h, h / 2); g.fillStyle = fill; g.fill()
      g.shadowColor = 'transparent'; g.font = `600 ${px}px ${FONT}`; g.fillStyle = color; g.fillText(t, W / 2, 10 + h / 2 + 0.5)
    }), x, y + 1, W, H, a)
  }
  private ring(r: number, x: number, y: number, a: number) {
    const W = r * 2 + 8
    this.put(this.pic(`o${r}`, W, W, (g) => { g.beginPath(); g.arc(W / 2, W / 2, r + 1.5, 0, 7); g.fillStyle = ACC; g.fill(); g.lineWidth = r > 9 ? 3 : 2.5; g.strokeStyle = '#fff'; g.stroke() }), x, y, W, W, a)
  }

  private wake() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw() }) }
  private draw = () => {
    const { m, cv, g, dpr } = this, now = performance.now(), W = cv.clientWidth, H = cv.clientHeight
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr) }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H)
    const all = this.seen.at(now), s = 512 * 2 ** m.getZoom(), c = m.getCenter(), ox = W / 2 - mx(c.lng) * s, oy = H / 2 - my(c.lat) * s
    let end = Math.max(this.seen.end, this.onA.end)
    const out = (x: number, y: number, r: number) => x < -r || y < -r || x > W + r || y > H + r
    for (const [k, l] of this.labels) {
      if (l.dying && now > l.a.end) { this.labels.delete(k); continue }
      end = Math.max(end, l.a.end, l.dx.end, l.dy.end)
      const x = l.x * s + ox + l.dx.at(now), y = l.y * s + oy + l.dy.at(now)
      if (all && !out(x, y, 140)) this.pill(l.area.label, MINT, '#fff', 13, x, y, all * l.a.at(now))
    }
    // what is leaving lies under what is coming, circles under prices
    const lists: Mark[][] = [[], [], []]
    for (const [k, q] of this.marks) {
      if (q.dying && now > q.a.end) { this.marks.delete(k); continue }
      end = Math.max(end, q.x.end, q.y.end, q.a.end, q.n.end, q.p.end)
      lists[q.dying ? 0 : q.it.ids.length > 1 ? 1 : 2].push(q)
    }
    lists[0].sort((a, b) => a.it.ids.length - b.it.ids.length)      // a small one goes in under a large one
    if (all) for (const l of lists) for (const q of l) {
      const x = q.x.at(now) * s + ox, y = q.y.at(now) * s + oy, a = all * q.a.at(now), n = q.n.at(now), many = q.it.ids.length
      if (out(x, y, 60)) continue
      if (many > 1) {
        const r = size(many)
        this.ring(r, x, y, a)
        this.put(this.pic(`n${q.it.label}`, 60, 24, (c) => { c.font = `600 14.5px ${FONT}`; c.fillStyle = '#fff'; c.fillText(q.it.label, 30, 12.5) }), x, y, 60, 24, a * n)
      } else {
        const p = q.p.at(now) * n
        this.ring(6, x, y, a * (1 - p)); this.pill(q.it.label, '#fff', INK, 14, x, y, a * p)
      }
    }
    const a = this.onA.at(now)
    if (this.on && a) this.pill(this.on.label, ACC, '#fff', 15.5, this.on.x * s + ox, this.on.y * s + oy, a)
    g.globalAlpha = 1
    if (now < end) this.wake()
  }

  /** What is under the finger, the upper first. */
  hit(x: number, y: number): Hit {
    if (!this.seen.b) return null
    const s = 512 * 2 ** this.m.getZoom(), c = this.m.getCenter(), ox = this.cv.clientWidth / 2 - mx(c.lng) * s, oy = this.cv.clientHeight / 2 - my(c.lat) * s
    let best: Mark | null = null, near = Infinity
    for (const q of this.marks.values()) {
      if (q.dying) continue
      const dx = Math.abs(q.it.x * s + ox - x), dy = Math.abs(q.it.y * s + oy - y), n = q.it.ids.length, r = size(n) + 5
      if (n > 1 ? Math.hypot(dx, dy) > r : q.p.b ? dx > this.wide(q.it.label, 14) / 2 + 14 || dy > 20 : Math.hypot(dx, dy) > 14) continue
      const d = Math.hypot(dx, dy)
      if (d < near) { near = d; best = q }
    }
    if (best) {
      const { ids, x: X, y: Y } = best.it
      if (ids.length < 2) return { kind: 'flat', id: ids[0] }
      let opens: number | null = null
      for (let z = this.level + 1; z <= TOP && opens === null; z++) if ((this.levels[z].find((i) => i.ids.includes(ids[0]))?.ids.length || 0) < ids.length) opens = z
      const [lng, lat] = back(X, Y)
      return { kind: 'group', ids, lng, lat, opens }
    }
    for (const l of this.labels.values()) if (!l.dying && Math.abs(l.x * s + ox + l.dx.b - x) < l.w / 2 + 4 && Math.abs(l.y * s + oy + l.dy.b - y) < 20) return { kind: 'area', area: l.area }
    return null
  }
}
