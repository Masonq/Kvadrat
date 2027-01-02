import { useState } from 'react'
import { emptyFilters } from './api'
import { readLS, writeLS } from './lib'

export interface Ask { deal: 'rent' | 'sale'; q: string; max: string; rooms: string; area: string }
export const toFilters = (a: Ask) => ({ ...emptyFilters(a.deal), q: a.q.trim(), price_max: Number(a.max) || null, districts: a.area ? [a.area] : [], rooms: !a.rooms ? [] : a.rooms === '0.5' || a.rooms === '4' ? [+a.rooms] : [+a.rooms, +a.rooms + 0.5] })

// what was typed stays while the tab lives: «back» from a flat must not lose it
let kept: Ask = { deal: readLS<string>('kvart_deal', 'rent') === 'sale' ? 'sale' : 'rent', q: '', max: '', rooms: '', area: '' }
export function useAsk() {
  const [a, setA] = useState(kept)
  return [a, (p: Partial<Ask>) => setA((x) => { kept = { ...x, ...p }; if (p.deal) writeLS('kvart_deal', p.deal); return kept })] as const
}
