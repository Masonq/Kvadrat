import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { IconArrowDownRight, IconArrowUpRight } from '@tabler/icons-react'
import { api } from '../api'
import { useStore } from '../store'
import { useT2 } from '../i18n2'
import { Seg } from './ui'
import { num } from '../format'

type S = {
  days: number
  series: { day: string; impressions: number; views: number; contacts: number; favs: number }[]
  total: { impressions: number; views: number; contacts: number; favs: number }
  prev: { views: number; contacts: number }
  sources: [string, number][]
}

/** Owner dashboard: totals with trend, views per day, where visitors come from. */
export function Stats() {
  const { lang } = useStore()
  const t2 = useT2()
  const [days, setDays] = useState<'7' | '30'>('30')
  const [s, setS] = useState<S | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => { api<S>(`/api/my/stats?days=${days}`).then(setS).catch(() => {}) }, [days])

  const max = useMemo(() => Math.max(4, ...(s?.series.map((x) => x.views) || [0])), [s])
  if (!s) return <div className="stats skeleton" style={{ height: 300 }} />
  const trend = (cur: number, prev: number) => {
    if (!prev) return null
    const p = Math.round(((cur - prev) / prev) * 100)
    if (!p) return null
    return <span className={`st-trend ${p > 0 ? 'up' : 'down'}`}>{p > 0 ? <IconArrowUpRight size={13} /> : <IconArrowDownRight size={13} />}{Math.abs(p)}%</span>
  }
  const tiles = [
    { k: 'impressions', l: t2.st_impr, v: s.total.impressions },
    { k: 'views', l: t2.st_views, v: s.total.views, tr: trend(s.total.views, s.prev.views) },
    { k: 'contacts', l: t2.st_contacts, v: s.total.contacts, tr: trend(s.total.contacts, s.prev.contacts) },
    { k: 'favs', l: t2.st_favs, v: s.total.favs },
  ]
  const W = 600, H = 120, n = s.series.length, gap = n > 14 ? 2 : 4
  const bw = (W - gap * (n - 1)) / n
  const fmtDay = (d: string) => new Date(d).toLocaleDateString(lang === 'sr' ? 'sr-Latn' : lang, { day: 'numeric', month: 'short' })
  const srcMax = Math.max(1, ...s.sources.map(([, v]) => v))
  const empty = !s.total.views && !s.total.impressions
  const h = hover != null ? s.series[hover] : null

  return (
    <section className="stats">
      <div className="stats-h">
        <h2>{t2.st_title}</h2>
        <Seg id="stdays" value={days} onChange={(v) => { setDays(v); setHover(null) }} options={[{ v: '7', label: t2.st_7 }, { v: '30', label: t2.st_30 }]} />
      </div>
      <div className="st-tiles">
        {tiles.map((x) => (
          <div key={x.k} className="st-tile">
            <span>{x.l}</span>
            <b className="tnum">{num(x.v)}</b>
            {x.tr}
          </div>
        ))}
      </div>
      {empty ? <p className="muted small st-empty">{t2.st_empty}</p> : (
        <>
          <div className="st-chart" onMouseLeave={() => setHover(null)}>
            <div className="st-tip" style={{ opacity: h ? 1 : 0, left: hover != null ? `${((hover + 0.5) / n) * 100}%` : '50%' }}>
              {h && <><b>{fmtDay(h.day)}</b><span>{t2.st_views}: {h.views} · {t2.st_contacts}: {h.contacts}</span></>}
            </div>
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={t2.st_views}>
              {[0.5, 1].map((g) => <line key={g} x1="0" x2={W} y1={H - H * g * 0.92} y2={H - H * g * 0.92} className="st-grid" />)}
              {s.series.map((x, i) => {
                const bh = Math.max(x.views ? 3 : 1.5, (x.views / max) * H * 0.92)
                return (
                  <g key={x.day} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
                    <rect x={i * (bw + gap)} y={0} width={bw + gap} height={H} fill="transparent" />
                    <motion.rect className={`st-bar ${hover === i ? 'on' : ''} ${x.views ? '' : 'zero'}`} x={i * (bw + gap)} width={bw} rx={Math.min(4, bw / 2)}
                      initial={{ y: H, height: 0 }} animate={{ y: H - bh, height: bh }} transition={{ duration: 0.5, delay: i * 0.012, ease: [0.32, 0.72, 0, 1] }} />
                  </g>
                )
              })}
            </svg>
            <div className="st-axis"><span>{fmtDay(s.series[0].day)}</span><span>{fmtDay(s.series[n - 1].day)}</span></div>
          </div>
          {s.sources.length > 0 && (
            <div className="st-src">
              <h3>{t2.st_src}</h3>
              {s.sources.map(([k, v]) => (
                <div key={k} className="st-src-row">
                  <span className="st-src-l">{t2[`src_${k}` as 'src_feed'] || k}</span>
                  <span className="st-src-bar"><motion.i initial={{ width: 0 }} animate={{ width: `${(v / srcMax) * 100}%` }} transition={{ duration: 0.5 }} /></span>
                  <b className="tnum">{num(v)}</b>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
