import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { IconHeart, IconHeartFilled } from '@tabler/icons-react'
import { api, type Card } from '../api'
import { useStore } from '../store'
import { placeLine, priceParts } from '../format'

/** Saved apartments as a 3-column grid of tiles (like a profile grid). */
export default function Favorites() {
  const { t, favs, user, toggleFav } = useStore()
  const [items, setItems] = useState<Card[] | null>(null)

  useEffect(() => {
    const ids = [...favs].reverse()
    if (user) api<{ items: Card[] }>('/api/favorites').then((r) => setItems(r.items)).catch(() => setItems([]))
    else if (!ids.length) setItems([])
    else api<{ items: Card[] }>('/api/listings/batch', { body: { ids } }).then((r) => setItems(r.items)).catch(() => setItems([]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  const list = (items || []).filter((c) => favs.has(c.id))
  return (
    <div className="page fav2">
      <header className="fav2-head">
        <h1>{t.fav_title} {t.fav_title2}</h1>
        <span className="tnum">{list.length || ''}</span>
      </header>
      {items && list.length === 0 && (
        <div className="fav2-empty">
          <span className="ic-box"><IconHeart size={34} /></span>
          <h3>{t.fav_empty}</h3>
          <p>{t.fav_empty_sub}</p>
          <Link className="btn btn-accent" to="/">{t.nav_feed}</Link>
        </div>
      )}
      <div className="fav2-grid">
        {items == null && Array.from({ length: 9 }, (_, i) => <div key={i} className="fav2-tile skeleton" />)}
        {list.map((c, i) => (
          <motion.div key={c.id} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: Math.min(i, 12) * 0.03 }}>
            <Link to={`/l/${c.id}`} className={`fav2-tile ${c.active === false ? 'gone' : ''}`}>
              {c.photos[0] && <img src={c.photos[0]} alt="" referrerPolicy="no-referrer" loading="lazy" />}
              <button className="fav2-heart" onClick={(e) => { e.preventDefault(); toggleFav(c.id) }} aria-label={t.favorites}><IconHeartFilled size={18} /></button>
              <div className="fav2-cap">
                <b className="tnum">{priceParts(c.price, c.deal, t).main}</b>
                <span>{placeLine(c)}</span>
              </div>
            </Link>
          </motion.div>
        ))}
      </div>
    </div>
  )
}
