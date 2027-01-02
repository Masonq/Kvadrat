import type { Card, Detail } from './api'

/* ---- a flat opens with what is already known about it ----
   The card that was tapped has the photo, the price, the address and the colour of the photo: the page is drawn with them at once
   and the rest comes in its place. A page seen a minute ago is shown whole and then refreshed. */
const cards = new Map<number, Card>(), full = new Map<number, Detail>()
const put = <T,>(m: Map<number, T>, id: number, v: T, max: number) => { m.delete(id); m.set(id, v); if (m.size > max) m.delete(m.keys().next().value!) }

/** For onClick of every link to a flat. */
export const peek = (c: Card) => () => put(cards, c.id, c, 60)
export const keep = (d: Detail) => put(full, d.id, d, 20)
/** The photo of the card stays the first one: in some rows it is not the first one of the flat. */
export function lead<T extends Card>(d: T): T {
  const u = cards.get(d.id)?.photos[0]
  return u && d.photos[0] !== u && d.photos.includes(u) ? { ...d, photos: [u, ...d.photos.filter((x) => x !== u)] } : d
}
export const known = (id: number): Detail | null => { const d = full.get(id); return d ? lead(d) : null }
/** A page made of the card alone. */
export function draft(id: number): Detail | null {
  const c = cards.get(id)
  return c ? { ...c, active: c.active !== false, description: null, lang: null, url: '', elevator: null, parking: null, terrace: null, ac: null, heating: null, can_translate: false, similar: [], bench: null, half: true } : null
}
