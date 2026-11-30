import { useEffect, useMemo, useState } from 'react'
import { DistrictPicker } from './DistrictPicker'
import { AREA_TICKS, PRICE_TICKS, RangeSlider } from './RangeSlider'
import { api, type City, type Deal, type Filters } from '../api'
import { useStore } from '../store'
import { fmt } from '../i18n'
import { num, roomsShort } from '../format'
import { IconCheck, IconChevronDown } from '@tabler/icons-react'
import { Check, Seg } from './ui'
import { useT2 } from '../i18n2'
import { IconRosette } from '@tabler/icons-react'

export const ROOM_OPTS = [0.5, 1, 1.5, 2, 2.5, 3, 4]

export interface Meta {
  districts: Record<string, { name: string; lat: number; lng: number }[]>
  counts: Record<string, Record<string, Record<string, number>>>
  bot: string
}

let metaCache: Promise<Meta> | null = null
export const loadMeta = () => (metaCache ??= api<Meta>('/api/meta').catch((e) => { metaCache = null; throw e }))

export function useMeta() {
  const [meta, setMeta] = useState<Meta | null>(null)
  useEffect(() => { loadMeta().then(setMeta).catch(() => {}) }, [])
  return meta
}

/** Live result count for a filter set (debounced). */
export function useCount(f: Filters) {
  const [n, setN] = useState<number | null>(null)
  const key = JSON.stringify(f)
  useEffect(() => {
    const ac = new AbortController()
    const tm = setTimeout(() => {
      api<{ total: number }>('/api/count', { body: { filters: f }, signal: ac.signal }).then((r) => setN(r.total)).catch(() => {})
    }, 250)
    return () => { clearTimeout(tm); ac.abort() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return n
}

export function FilterPanel({ f, set, showDealCity = true }: { f: Filters; set: (f: Filters) => void; showDealCity?: boolean }) {
  const { t } = useStore()
  const meta = useMeta()
  const upd = (p: Partial<Filters>) => set({ ...f, ...p })
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])
  const [allD, setAllD] = useState(false)

  const districts = useMemo(() => {
    const list = meta?.districts[f.city] || []
    const counts = meta?.counts[f.city]?.[f.deal] || {}
    return list.map((d) => ({ ...d, n: counts[d.name] || 0 })).sort((a, b) => b.n - a.n)
  }, [meta, f.city, f.deal])
  const shownD = allD ? districts : districts.slice(0, 10).concat(districts.slice(10).filter((d) => f.districts.includes(d.name)))

  const t2 = useT2()
  const pricePh = f.deal === 'sale' ? ['50 000', '300 000'] : f.deal === 'daily' ? ['20', '150'] : ['300', '1 500']

  return (
    <div>
      {showDealCity && (
        <div className="fgroup" style={{ display: 'grid', gap: 10 }}>
          <Seg id="fp-deal" value={f.deal} onChange={(v: Deal) => upd({ deal: v, price_min: null, price_max: null })}
            options={[{ v: 'rent', label: t.deal_rent }, { v: 'daily', label: t.deal_daily }, { v: 'sale', label: t.deal_sale }]} />
          <Seg id="fp-city" value={f.city} onChange={(v: City) => upd({ city: v, districts: [], polygon: [] })}
            options={[{ v: 'beograd', label: t.city_beograd }, { v: 'novi-sad', label: t.city_novi_sad }]} />
        </div>
      )}
      <div className="fgroup">
        <button type="button" role="switch" aria-checked={!!f.direct} className={`direct-pick ${f.direct ? 'on' : ''}`} onClick={() => upd({ direct: !f.direct })}>
          <span className="direct-ic"><IconRosette size={20} /></span>
          <span className="direct-txt"><b>{t2.direct_t}</b><small>{t2.direct_s}</small></span>
          <span className={`toggle ${f.direct ? 'on' : ''}`} aria-hidden><i /></span>
        </button>
      </div>
      <div className="fgroup">
        <span className="flabel">{t.price_any}{f.deal === 'rent' ? ` ${t.per_rent}` : f.deal === 'daily' ? ` ${t.per_daily}` : ''}</span>
        <div className="range">
          <input className="input tnum" inputMode="numeric" placeholder={`${t.min} ${pricePh[0]}`} value={f.price_min ?? ''}
            onChange={(e) => upd({ price_min: e.target.value ? Number(e.target.value.replace(/\D/g, '')) : null })} />
          <input className="input tnum" inputMode="numeric" placeholder={`${t.max} ${pricePh[1]}`} value={f.price_max ?? ''}
            onChange={(e) => upd({ price_max: e.target.value ? Number(e.target.value.replace(/\D/g, '')) : null })} />
        </div>
        <RangeSlider ticks={PRICE_TICKS[f.deal]} min={f.price_min} max={f.price_max} onChange={(a, b) => upd({ price_min: a, price_max: b })}
          format={(v, e) => (e === 'min' ? t.any_min : e === 'max' ? t.any_max : `€ ${num(v)}`)} />
      </div>
      <div className="fgroup">
        <span className="flabel">{t.rooms}</span>
        <div className="chips-wrap">
          {ROOM_OPTS.map((r) => (
            <button key={r} type="button" className={`chip ${f.rooms.includes(r) ? 'on' : ''}`} onClick={() => upd({ rooms: toggle(f.rooms, r) })}>
              {roomsShort(r, t)}
            </button>
          ))}
        </div>
      </div>
      <div className="fgroup">
        <span className="flabel">{t.area_m2}</span>
        <div className="range">
          <input className="input tnum" inputMode="numeric" placeholder={`${t.min} 30`} value={f.m2_min ?? ''}
            onChange={(e) => upd({ m2_min: e.target.value ? Number(e.target.value.replace(/\D/g, '')) : null })} />
          <input className="input tnum" inputMode="numeric" placeholder={`${t.max} 120`} value={f.m2_max ?? ''}
            onChange={(e) => upd({ m2_max: e.target.value ? Number(e.target.value.replace(/\D/g, '')) : null })} />
        </div>
        <RangeSlider ticks={AREA_TICKS} min={f.m2_min} max={f.m2_max} onChange={(a, b) => upd({ m2_min: a, m2_max: b })}
          format={(v, e) => (e === 'min' ? t.any_min : e === 'max' ? t.any_max : `${v} ${t.m2}`)} />
      </div>
      <div className="fgroup">
        <div className="flabel-row">
          <span className="flabel">{t.districts}{f.districts.length > 0 && <b className="flabel-n">{f.districts.length}</b>}</span>
          <div className="flabel-actions">
            {f.districts.length > 0 && <button type="button" className="flabel-reset" onClick={() => upd({ districts: [] })}>{t.clear}</button>}
            <DistrictPicker city={f.city} items={districts} selected={f.districts} onToggle={(name) => upd({ districts: toggle(f.districts, name) })} onClear={() => upd({ districts: [] })} />
          </div>
        </div>
        <div className="dchips">
          {shownD.map((d) => {
            const on = f.districts.includes(d.name)
            return (
              <button type="button" key={d.name} className={`dchip ${on ? 'on' : ''} ${d.n ? '' : 'zero'}`} onClick={() => upd({ districts: toggle(f.districts, d.name) })}>
                <span className="dchip-ic"><IconCheck size={14} stroke={3} /></span>
                {d.name}
                {d.n > 0 && <em className="tnum">{d.n}</em>}
              </button>
            )
          })}
          {districts.length > 10 && (
            <button type="button" className="dchip more" onClick={() => setAllD((v) => !v)}>
              {allD ? t.d_less : fmt(t.d_more, districts.length - 10)}<IconChevronDown size={15} style={{ transition: 'transform .3s', transform: allD ? 'rotate(180deg)' : '' }} />
            </button>
          )}
        </div>
      </div>
      {f.deal !== 'sale' && (
        <div className="fgroup">
          <span className="flabel">{t.furnished}</span>
          <div className="chips-wrap">
            {(['yes', 'semi', 'no'] as const).map((v) => (
              <button key={v} type="button" className={`chip ${f.furnished.includes(v) ? 'on' : ''}`} onClick={() => upd({ furnished: toggle(f.furnished, v) })}>
                {t[`furn_${v}`]}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="fgroup" style={{ borderBottom: 0 }}>
        <Check on={!!f.owner} onChange={(v) => upd({ owner: v })}>{t.owner_only}</Check>
        <Check on={!!f.below_market} onChange={(v) => upd({ below_market: v })}>{t.below_only}</Check>
        {f.deal !== 'sale' && <Check on={!!f.pets} onChange={(v) => upd({ pets: v })}>{t.pets}</Check>}
        <Check on={!!f.exact_geo} onChange={(v) => upd({ exact_geo: v })}>{t.exact_geo}</Check>
        <Check on={!!f.not_first} onChange={(v) => upd({ not_first: v })}>{t.not_first}</Check>
        <Check on={!!f.not_last} onChange={(v) => upd({ not_last: v })}>{t.not_last}</Check>
      </div>
    </div>
  )
}
