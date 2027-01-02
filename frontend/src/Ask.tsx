import { emptyFilters } from './api'

export interface Ask { deal: 'rent' | 'sale'; q: string; max: string; rooms: string; area: string; chip?: boolean }      // chip: the district was chosen over the list, not in the search
export const toFilters = (a: Ask) => ({ ...emptyFilters(a.deal), q: a.q.trim(), price_max: Number(a.max) || null, districts: a.area ? [a.area] : [], rooms: !a.rooms ? [] : a.rooms === '0.5' || a.rooms === '4' ? [+a.rooms] : [+a.rooms, +a.rooms + 0.5] })
