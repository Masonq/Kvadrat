import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { IconBellFilled, IconSearch } from '@tabler/icons-react'
import { api, emptyFilters } from './api'
import { num, readLS, writeLS } from './lib'
import { useStore } from './store'
import { Art } from './ui'

/** Belgrade at dusk in three paper layers: the bridge on Ada, the temple of St. Sava, the western gate. */
const City = () => (
  <svg className="hi-city" viewBox="0 0 800 210" preserveAspectRatio="xMinYMax slice" aria-hidden>
    <g fill="#F9CDB3">
      <path d="M0 210V128h34v-14h30v26h26V98h28v36h24v-18h36v30h26v-40h30v30h40v-22h32v36h30V92h26v44h36v-26h30v30h32V88h26v46h36v-24h34v34h40v-46h30v38h38v-22h32v30h36v-40h30v112Z" />
      <path d="M706 98l4-74 4 74Z" /><circle cx="710" cy="62" r="6" />
    </g>
    <g fill="#F2B696">
      <g className="hi-bridge"><path d="M98 172 106 20h4l8 152Z" />
      <g stroke="#F2B696" strokeWidth="1.6">{[0, 1, 2, 3, 4, 5].map((i) => <path key={i} d={`M108 ${30 + i * 13}L${4 + i * 15} 164M108 ${30 + i * 13}L${212 - i * 15} 164`} />)}</g>
      <path d="M0 162h226v8H0Z" /></g>
      <g className="hi-temple"><path d="M264 176v-44h10v-14c0-8 5-13 11-15v-8h2v8c6 2 11 7 11 15v14h8v-22c0-26 17-40 34-44V52h-5v-3h5v-7h4v7h5v3h-5v14c17 4 34 18 34 44v22h8v-14c0-8 5-13 11-15v-8h2v8c6 2 11 7 11 15v14h10v44Z" /><path fill="#FFE7D3" d="M316 140c0-9 4-13 7-13s7 4 7 13v14h-14Zm20 0c0-9 4-13 7-13s7 4 7 13v14h-14Zm20 0c0-9 4-13 7-13s7 4 7 13v14h-14Z" /></g>
      <g className="hi-gate"><path d="M462 176V66h26v-10h10v120Zm46 0V78h22v98Zm-14-86h20v10h-20Z" /><path fill="#FFE7D3" d="M470 84h7v10h-7Zm0 20h7v10h-7Zm0 20h7v10h-7Zm44-32h7v10h-7Zm0 20h7v10h-7Z" /></g>
      <path d="M566 176v-52l22-16 22 16v52Zm56 0v-74h34v74Zm44 0v-46l20-14 20 14v46Zm52 0v-62h36v62Z" />
    </g>
    <g fill="#FFE7D3">{[[630, 114], [644, 114], [630, 132], [644, 132], [582, 134], [728, 126], [742, 126]].map(([x, y]) => <rect key={`${x}${y}`} x={x} y={y} width="7" height="10" rx="2" />)}</g>
    <path fill="#BFDDE2" d="M0 170c120-9 230 8 380 0s280-8 420 0v40H0Z" />
    <path fill="#fff" opacity=".55" d="M40 181h46v2H40Zm92 5h30v2h-30Zm150-7h54v2h-54Z" />
    <path fill="#CFE2BE" d="M800 172c-90-26-210-24-300-2-70 17-150 16-240 14-90-1-180 1-260 10v16h800Z" />
  </svg>
)

let known: Record<string, number> | null = null

export function Hello() {
  const nav = useNavigate()
  const { user, badges, need } = useStore()
  // a service name or a very long one would break the line
  const word = user?.name?.trim().split(/\s+/)[0] || ''
  const first = word && word.length <= 14 && word !== 'Администратор' ? word : ''
  const [deal, setDeal] = useState<string>(() => (readLS<string>('kvart_deal', 'rent') === 'sale' ? 'sale' : 'rent'))
  const [n, setN] = useState(known)
  useEffect(() => {
    const one = (d: string) => api<{ total: number }>('/api/count', { body: { filters: { ...emptyFilters(d as any) } } }).then((r) => r.total)
    Promise.all([one('rent'), one('sale')]).then(([rent, sale]) => setN((known = { rent, sale }))).catch(() => {})
  }, [])
  const pick = (d: string) => { setDeal(d); writeLS('kvart_deal', d) }
  return (
    <section className="hi">
      <div className="hi-sky"><i className="hi-sun" /><City /></div>
      <header className="hi-top">
        <span className="hi-logo"><Art n="h_zh" />Kvart</span>
        <button className="hi-bell" aria-label={`Уведомления${badges.notices ? `: ${badges.notices} новых` : ''}`} onClick={() => need(() => nav('/notices'))}><IconBellFilled size={22} />{badges.notices > 0 && <i>{badges.notices > 9 ? '9+' : badges.notices}</i>}</button>
      </header>
      <motion.div className="hi-tx" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
        <p>Привет{first && `, ${first}`}!</p>
        <h1>Найдём уютный дом в&nbsp;Белграде</h1>
      </motion.div>
      <motion.div className="hi-house" initial={{ opacity: 0, y: 18, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 170, damping: 17, delay: 0.08 }}><Art n="h_house" /></motion.div>
      <div className="hi-card">
        <div className="hi-seg" role="radiogroup" aria-label="Что ищете">{[['rent', 'Снять||жильё'], ['sale', 'Купить']].map(([v, l]) => (
          <button key={v} role="radio" aria-checked={deal === v} className={deal === v ? 'on' : ''} onClick={() => pick(v)}>{deal === v && <motion.i layoutId="hi" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}<span>{l}{n && n[v] > 0 && <small>{num(n[v])}</small>}</span></button>))}</div>
        <div className="hi-find"><button onClick={() => nav(`/search?deal=${deal}&focus=1`)}>Район, улица или метраж</button><button className="hi-go" aria-label="Показать квартиры" onClick={() => nav(`/search?deal=${deal}`)}><IconSearch size={22} stroke={2.4} /></button></div>
      </div>
    </section>
  )
}
