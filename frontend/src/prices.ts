import { useEffect, useMemo, useState } from 'react'
import { api } from './api'
import type { Ask } from './Ask'

/* ---- the numbers in the search window: a short list «district, price, rooms» comes once, the phone counts by itself ---- */
type Flat = [number, number | null, number | null]      // the place in `areas` or -1, €, rooms
interface List { areas: string[]; from: (number | null)[]; flats: Flat[] }
const kept = new Map<string, { l: List; at: number }>()
const FRESH = 120000
const fresh = (k: string) => { const x = kept.get(k); return x && Date.now() - x.at < FRESH ? x.l : null }

function useList(deal: string, q: string, on: boolean) {
  const key = `${deal}|${q}`
  const [, redraw] = useState(0)
  useEffect(() => {
    if (!on || fresh(key)) return
    const ac = new AbortController()
    const t = setTimeout(() => api<List>(`/api/home/prices?deal=${deal}&q=${encodeURIComponent(q)}`, { signal: ac.signal }).then((l) => { if (kept.size > 30) kept.clear(); kept.set(key, { l, at: Date.now() }); redraw((x) => x + 1) }).catch(() => {}), q ? 300 : 0)
    return () => { clearTimeout(t); ac.abort() }
  }, [key, on]) // eslint-disable-line react-hooks/exhaustive-deps
  return kept.get(key)?.l || null
}

const at = (l: number[], p: number) => l[Math.min(l.length - 1, Math.floor(l.length * p))]
/** The scale: the last column takes the dearest twentieth, so a few palaces do not squeeze the rest. */
function scale(deal: string, flats: Flat[]) {
  const l = flats.map((x) => x[1]).filter((x): x is number => !!x).sort((a, b) => a - b), one = deal === 'sale' ? 50000 : 100
  if (l.length < 8) return deal === 'sale' ? { lo: 50000, hi: 450000, bin: one, step: one / 2 } : { lo: 300, hi: 1600, bin: one, step: one / 2 }
  const lo = Math.max(one, Math.floor(at(l, 0.03) / one) * one), hi = Math.max(lo + one * 6, Math.ceil(Math.min(at(l, 0.95), at(l, 0.75) * 2.5) / one) * one)
  let bin = l.length > 300 && (hi - lo) / one <= 15 ? one / 2 : one
  while ((hi - lo) / bin > 30) bin *= 2
  return { lo, hi: lo + Math.ceil((hi - lo) / bin) * bin, bin, step: one / 2 }
}
const fits = (rooms: string, r: number | null) => !rooms || (r != null && (rooms === '4' ? r >= 4 : rooms === '0.5' ? r === 0.5 : r === +rooms || r === +rooms + 0.5))      // the same as toFilters

export function usePrices(a: Ask, known: { id: string; n: number }[], open: boolean) {
  const q = a.q.trim(), base = useList(a.deal, '', open), some = useList(a.deal, q, open && !!q), l = q ? some : base
  return useMemo(() => {
    const s = scale(a.deal, base?.flats || []), max = +a.max || Infinity
    // districts with the most flats; the chosen one is always among them
    const names = base ? base.areas : known.map((x) => x.id), nine = names.slice(0, 9)
    if (a.area && !nine.includes(a.area)) nine.splice(Math.min(8, nine.length), 1, a.area)
    const roomy = l?.flats.filter((x) => fits(a.rooms, x[2])), cheap = roomy?.filter((x) => max === Infinity || (x[1] != null && x[1] <= max))
    const by = new Map<string, number>()
    cheap?.forEach((x) => { const d = l!.areas[x[0]]; by.set(d, (by.get(d) || 0) + 1) })
    const low = (base?.from || []).filter((x): x is number => x != null)
    const here = roomy?.filter((x) => !a.area || l!.areas[x[0]] === a.area).map((x) => x[1]).filter((x): x is number => x != null).sort((x, y) => x - y) || []
    const bins = Array<number>(Math.round((s.hi - s.lo) / s.bin)).fill(0)
    here.forEach((p) => bins[Math.max(0, Math.min(bins.length - 1, Math.ceil((p - s.lo) / s.bin) - 1))]++)
    const nice = (x: number) => Math.round(x / s.step) * s.step
    return {
      ...s, bins, ready: !!base, total: cheap ? (a.area ? by.get(a.area) || 0 : cheap.length) : null,
      usual: here.length > 3 ? [nice(at(here, 0.25)), nice(at(here, 0.75))] as const : null,
      areas: [{ id: '', n: cheap ? cheap.length : null, from: low.length ? Math.min(...low) : null }, ...nine.map((id) => ({ id, n: cheap ? by.get(id) || 0 : null, from: base?.from[base.areas.indexOf(id)] ?? null }))],
    }
  }, [base, l, a.deal, a.area, a.max, a.rooms, known])
}
