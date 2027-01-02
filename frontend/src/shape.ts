/* ---- a shape drawn with a finger ----
   As in the iPhone's markup: when the finger rests at the end, an uneven outline becomes a true circle, oval or rectangle, with its tilt.
   What looks like none of them stays as it was drawn, only smooth and closed. Everything here is in pixels of the screen. */
export type P = [number, number]
export interface Shape { kind: 'circle' | 'oval' | 'rect' | 'free'; pts: P[] }

const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1])
const TAU = Math.PI * 2

/** n points at equal steps along the closed outline. */
function even(l: P[], n: number): P[] {
  const c = [...l, l[0]], len = c.slice(1).map((p, i) => dist(p, c[i])), all = len.reduce((a, b) => a + b, 0), out: P[] = []
  let i = 0, gone = 0
  for (let k = 0; k < n; k++) {
    const at = (all * k) / n
    while (i < len.length - 1 && gone + len[i] < at) gone += len[i++]
    const t = len[i] ? (at - gone) / len[i] : 0
    out.push([c[i][0] + (c[i + 1][0] - c[i][0]) * t, c[i][1] + (c[i + 1][1] - c[i][1]) * t])
  }
  return out
}
/** People draw past the beginning: the tail is cut where it comes closest to it. */
function close(l: P[]): P[] {
  let best = l.length - 1
  for (let i = Math.ceil(l.length * 0.75); i < l.length; i++) if (dist(l[i], l[0]) < dist(l[best], l[0])) best = i
  return l.slice(0, best + 1)
}
/** Area, centre and spread of the figure inside the outline. */
function mass(l: P[]) {
  let a = 0, x = 0, y = 0
  const each = (f: (p: P, q: P, c: number) => void) => l.forEach((p, i) => { const q = l[(i + 1) % l.length]; f(p, q, p[0] * q[1] - q[0] * p[1]) })
  each((p, q, c) => { a += c / 2; x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c })
  x /= 6 * a; y /= 6 * a
  let xx = 0, yy = 0, xy = 0
  l = l.map((p) => [p[0] - x, p[1] - y])
  each((p, q, c) => { xx += (p[0] ** 2 + p[0] * q[0] + q[0] ** 2) * c; yy += (p[1] ** 2 + p[1] * q[1] + q[1] ** 2) * c; xy += (p[0] * q[1] + 2 * p[0] * p[1] + 2 * q[0] * q[1] + q[0] * p[1]) * c })
  return { a: Math.abs(a), x, y, xx: xx / 12 / a, yy: yy / 12 / a, xy: xy / 24 / a }
}
const turn = (p: P, t: number): P => [p[0] * Math.cos(t) - p[1] * Math.sin(t), p[0] * Math.sin(t) + p[1] * Math.cos(t)]
/** A nearly straight figure is meant to be straight. */
const upright = (t: number) => { const q = Math.round(t / (Math.PI / 2)) * (Math.PI / 2); return Math.abs(t - q) < 0.1 ? q : t }

export function recognise(raw: P[]): Shape {
  const l = even(close(raw), 120), m = mass(l), size = Math.sqrt(m.a)
  if (raw.length < 8 || size < 24 || dist(raw[0], close(raw).at(-1)!) > size * 0.7) return free(raw)
  const mean = (d: (p: P) => number) => Math.sqrt(l.reduce((s, p) => s + d(p) ** 2, 0) / l.length) / size
  // oval with the same spread
  const mid = (m.xx + m.yy) / 2, dif = Math.hypot((m.xx - m.yy) / 2, m.xy)
  let a = 2 * Math.sqrt(mid + dif), b = 2 * Math.sqrt(Math.max(1, mid - dif)), t = Math.atan2(2 * m.xy, m.xx - m.yy) / 2
  const round = b / a > 0.8
  if (round) { a = b = Math.sqrt(a * b); t = 0 } else t = upright(t)
  const away = (p: P) => { const q = turn([p[0] - m.x, p[1] - m.y], -t), k = Math.hypot(q[0] / a, q[1] / b) || 1; return Math.hypot(...q) * (1 - 1 / k) }
  const worst = (d: (p: P) => number) => Math.max(...l.map((p) => Math.abs(d(p)))) / size      // a deep bay or a horn: it was not meant to be a plain figure
  const oval = worst(away) > 0.2 ? 1 : mean(away)
  // the smallest rectangle round the outline, then brought to the area of the drawing
  let w = 0, h = 0, s = 0, c: P = [0, 0], least = Infinity
  for (let i = 0; i < 90; i++) {
    const v = (i * Math.PI) / 180, r = l.map((p) => turn(p, -v)), xs = r.map((p) => p[0]), ys = r.map((p) => p[1])
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), area = (x1 - x0) * (y1 - y0)
    if (area < least) { least = area; w = x1 - x0; h = y1 - y0; s = v; c = turn([(x0 + x1) / 2, (y0 + y1) / 2], v) }
  }
  const fit = Math.sqrt(Math.min(1, (m.a * 1.02) / least))
  w *= fit; h *= fit
  if (Math.min(w, h) / Math.max(w, h) > 0.9) w = h = Math.sqrt(w * h)
  s = upright(s)
  const side = (p: P) => { const q = turn([p[0] - c[0], p[1] - c[1]], -s), dx = Math.abs(q[0]) - w / 2, dy = Math.abs(q[1]) - h / 2; return dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy) }
  const rect = worst(side) > 0.2 ? 1 : mean(side)
  if (Math.min(oval, rect) > 0.085) return free(raw)
  if (rect < oval) return { kind: 'rect', pts: ([[-w, -h], [w, -h], [w, h], [-w, h]] as P[]).map((p) => { const q = turn([p[0] / 2, p[1] / 2], s); return [q[0] + c[0], q[1] + c[1]] }) }
  return { kind: round ? 'circle' : 'oval', pts: Array.from({ length: 40 }, (_, i) => { const q = turn([a * Math.cos((TAU * i) / 40), b * Math.sin((TAU * i) / 40)], t); return [q[0] + m.x, q[1] + m.y] as P }) }
}
/** The outline as it was drawn: closed, without the trembling of the hand. */
export function free(raw: P[]): Shape {
  let l = even(close(raw), 48)
  for (let k = 0; k < 2; k++) l = l.map((p, i) => { const q = l[(i + 47) % 48], r = l[(i + 1) % 48]; return [(q[0] + 2 * p[0] + r[0]) / 4, (q[1] + 2 * p[1] + r[1]) / 4] })
  return { kind: 'free', pts: l }
}
/** The outline on its way to the shape, t from 0 to 1: every point goes to the closest one on the shape. */
export function between(raw: P[], to: P[]): (t: number) => P[] {
  const l = even(close(raw), 160), goal = l.map((p) => {
    let best: P = to[0], d = Infinity
    to.forEach((a, i) => {
      const b = to[(i + 1) % to.length], x = b[0] - a[0], y = b[1] - a[1], k = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))), q: P = [a[0] + x * k, a[1] + y * k], e = dist(p, q)
      if (e < d) { d = e; best = q }
    })
    return best
  })
  return (t) => l.map((p, i) => [p[0] + (goal[i][0] - p[0]) * t, p[1] + (goal[i][1] - p[1]) * t])
}
