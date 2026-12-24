import { useRef, useState } from 'react'
import { Link, useNavigate, useNavigationType } from 'react-router-dom'
import { motion } from 'motion/react'
import { IconBellFilled, IconChevronRight, IconHeart, IconHeartFilled, IconSearch } from '@tabler/icons-react'
import { api, type Card } from '../api'
import { viewed } from '../device'
import { EndlessGrid, useEndless } from '../feed'
import { Seg } from '../Filters'
import { InstallCard } from '../Install'
import { readLS, writeLS } from '../lib'
import { useStore } from '../store'
import { Art, Failed, FlatCard, FlatSkeleton, useLoad, useTitle } from '../ui'

const TILES = [
  { to: '/search', name: 'Жильё', text: 'Аренда и продажа', art: 'h_zh', tone: 'peach' },
  { to: '/services', name: 'Услуги', text: 'Для жизни и переезда', art: 'h_us', tone: 'mint' },
  { to: '/services/handyman', name: 'Ремонт', text: 'Мастер на все руки', art: 'h_re', tone: 'sand' },
  { to: '/services/cleaning', name: 'Клининг', text: 'Чистота и уют', art: 'h_cl', tone: 'mint' },
]

let picks: { mix: Card[]; at: number } | null = null
let signals: { viewed: number[]; liked: number[] } | null = null

export default function Home() {
  useTitle('')
  const nav = useNavigate()
  const { user, badges, need, favs } = useStore()
  const type = useNavigationType()
  // a service name or a very long one would break the line
  const word = user?.name?.trim().split(/\s+/)[0] || ''
  const first = word && word.length <= 9 && word !== 'Администратор' ? word : ''
  const last = readLS<string>('kvart_last', '')
  const { d, err, reload } = useLoad(async () => {
    if (picks && Date.now() - picks.at < 600000) return picks
    const one = (deal: string) => api<{ items: Card[] }>('/api/search', { body: { filters: { deal, with_photo: true }, sort: 'best', limit: 6 } })
    const [rent, sale] = await Promise.all([one('rent'), one('sale')])
    const mix: Card[] = []
    for (let i = 0; i < 6; i++) for (const l of [rent.items, sale.items]) if (l[i]) mix.push(l[i])
    return (picks = { mix, at: Date.now() })
  }, [])
  const [deal, setDeal] = useState(() => readLS('kvart_feed', 'all'))
  // what the person likes is read once per visit to the page: the order must not jump while scrolling
  const [me] = useState(() => (type === 'POP' && signals ? signals : (signals = { viewed: viewed(), liked: [...favs].reverse() })))
  const feed = useEndless(`feed:${deal}:${me.viewed.join()}:${me.liked.join()}`, (page, signal) => api('/api/feed', { body: { deal, page, limit: 24, ...me }, signal }))
  return (
    <main className="page home">
      <section className="hello">
        <Art n="h_house" className="hello-art" />
        <div className="hello-tx">
          <h1>Привет{first && `, ${first}`}! <IconHeartFilled size={20} className="coral beat" /></h1>
          <p>Поможем найти уютный дом в&nbsp;Белграде</p>
        </div>
        <button className="bell" aria-label={`Уведомления${badges.notices ? `: ${badges.notices} новых` : ''}`} onClick={() => need(() => nav('/notices'))}>
          <IconBellFilled size={22} />{badges.notices > 0 && <i className="dot" />}
        </button>
      </section>

      <button className="searchbar" onClick={() => nav('/search?focus=1')}><IconSearch size={20} />Найти уютный дом...</button>

      <nav className="tiles" aria-label="Разделы">
        {TILES.map((t, i) => (
          <motion.div key={t.to} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, type: 'spring', stiffness: 260, damping: 20 }}>
            <Link to={t.to} className={`tile ${t.tone}`}><b>{t.name}</b><span>{t.text}</span><Art n={t.art} /></Link>
          </motion.div>
        ))}
      </nav>

      {err ? <Failed retry={reload} /> : (
        <>
          {(!d || d.mix.length > 0) && <Row title="Подборки для вас" to={`/search${last ? '?' + last : ''}`} items={d?.mix} />}
          {d?.mix.length === 0 && <p className="soft">Объявления скоро появятся.</p>}
        </>
      )}

      <Link to="/articles" className="banner">
        <Art n="h_girl" className="banner-l" />
        <span><b>Новый в Белграде?</b>Вот полезные советы для начала жизни здесь <IconHeart size={14} className="coral" /></span>
        <Art n="h_book" className="banner-r" />
      </Link>

      <InstallCard />

      {!(feed.items && !feed.items.length) && <section className="feed">
        <div className="sec"><h2>Лента</h2></div>
        <Seg value={deal} set={(v) => { setDeal(v); writeLS('kvart_feed', v) }} items={[['all', 'Для вас'], ['rent', 'Аренда'], ['sale', 'Продажа']]} />
        {feed.err && !feed.items ? <Failed retry={feed.retry} /> : <EndlessGrid f={feed} />}
      </section>}
    </main>
  )
}

function Row({ title, to, items }: { title: string; to: string; items?: Card[] }) {
  const box = useRef<HTMLDivElement>(null)
  return (
    <section>
      <div className="sec"><h2>{title}</h2><Link to={to}>Смотреть все <IconChevronRight size={18} /></Link></div>
      <div className="row" ref={box}>{items ? items.map((c, i) => <FlatCard key={c.id} c={c} i={i} />) : [0, 1, 2, 3].map((i) => <FlatSkeleton key={i} />)}</div>
    </section>
  )
}
