import { useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { IconBellFilled, IconChevronRight, IconHeart, IconHeartFilled, IconSearch } from '@tabler/icons-react'
import { api, type Card } from '../api'
import { readLS } from '../lib'
import { useStore } from '../store'
import { Art, Failed, FlatCard, FlatSkeleton, useLoad, useTitle } from '../ui'

const TILES = [
  { to: '/search', name: 'Жильё', text: 'Аренда и продажа', art: 'h_zh', tone: 'peach' },
  { to: '/services', name: 'Услуги', text: 'Для жизни и переезда', art: 'h_us', tone: 'mint' },
  { to: '/services/handyman', name: 'Ремонт', text: 'Мастер на все руки', art: 'h_re', tone: 'sand' },
  { to: '/services/cleaning', name: 'Клининг', text: 'Чистота и уют', art: 'h_cl', tone: 'mint' },
]

export default function Home() {
  useTitle('')
  const nav = useNavigate()
  const { user, badges, need } = useStore()
  const last = readLS<string>('kvart_last', '')
  const { d, err, reload } = useLoad(async () => {
    const one = (deal: string) => api<{ items: Card[] }>('/api/search', { body: { filters: { deal, with_photo: true }, sort: 'best', limit: 12 } })
    const [rent, sale] = await Promise.all([one('rent'), one('sale')])
    return { mix: rent.items.slice(0, 6).flatMap((x, i) => [x, ...(sale.items[i] ? [sale.items[i]] : [])]), fresh: rent.items.slice(6), any: rent.items.length + sale.items.length }
  }, [])
  return (
    <main className="page home">
      <section className="hello">
        <Art n="h_house" className="hello-art sway" />
        <div className="hello-tx">
          <h1>Привет{user?.name ? `, ${user.name.split(' ')[0]}` : ''}! <IconHeartFilled size={20} className="coral beat" /></h1>
          <p>Мы поможем найти уютный дом в&nbsp;Белграде&nbsp;<IconHeart size={15} className="coral" /></p>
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
          {(!d || d.any > 0) && <Row title="Подборки для вас" to={`/search${last ? '?' + last : ''}`} items={d?.mix} />}
          {d?.any === 0 && <p className="soft">Объявления скоро появятся.</p>}
        </>
      )}

      <Link to="/articles" className="banner">
        <Art n="h_girl" className="banner-l" />
        <span><b>Новый в Белграде?</b>Вот полезные советы для начала жизни здесь <IconHeart size={14} className="coral" /></span>
        <Art n="h_book" className="banner-r" />
      </Link>

      {d && d.fresh.length > 0 && <Row title="Ещё в аренду" to="/search?deal=rent&sort=new" items={d.fresh} />}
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
