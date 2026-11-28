import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { IconChevronDown, IconHeart } from '@tabler/icons-react'
import { api, type Card } from '../api'
import { useStore } from '../store'
import { ListingCard, CardSkeleton } from '../components/ListingCard'
import { gsap, reduced, useReveal } from '../motion'
import { Footer } from '../components/Chrome'
import heart from '../assets/img/heart.webp'

export default function Favorites() {
  const { t, favs, user } = useStore()
  const [items, setItems] = useState<Card[] | null>(null)
  const [shown, setShown] = useState(12)
  const root = useRef<HTMLDivElement>(null)
  const ids = [...favs].reverse()

  useEffect(() => {
    if (user) api<{ items: Card[] }>('/api/favorites').then((r) => setItems(r.items)).catch(() => setItems([]))
    else if (!ids.length) setItems([])
    else api<{ items: Card[] }>('/api/listings/batch', { body: { ids } }).then((r) => setItems(r.items)).catch(() => setItems([]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  useLayoutEffect(() => {
    if (reduced()) return
    const ctx = gsap.context(() => {
      gsap.from('.page-hero h1 .ln > span', { yPercent: 110, duration: 1.2, ease: 'expo.out', stagger: 0.1 })
      gsap.from('.page-hero .art', { scale: 0.7, rotate: -12, opacity: 0, duration: 1.6, ease: 'expo.out' })
      gsap.to('.page-hero .art', { y: 80, rotate: 10, ease: 'none', scrollTrigger: { trigger: '.page-hero', start: 'top top', end: 'bottom top', scrub: true } })
    }, root)
    return () => ctx.revert()
  }, [])

  useReveal(root, [items, shown])
  const list = (items || []).filter((c) => favs.has(c.id))

  return (
    <div className="page" ref={root}>
      <section className="page-hero">
        <img className="art" src={heart} alt="" />
        <div className="wrap">
          <h1>
            <span className="ln" style={{ display: 'block', overflow: 'hidden' }}><span style={{ display: 'inline-block' }}>{t.fav_title}</span></span>
            <span className="ln" style={{ display: 'block', overflow: 'hidden' }}><span style={{ display: 'inline-block' }}>{t.fav_title2}</span></span>
          </h1>
          <p>{t.fav_sub}</p>
        </div>
      </section>
      <div className="wrap">
        {items == null && <div className="fav-grid">{Array.from({ length: 4 }, (_, i) => <CardSkeleton key={i} />)}</div>}
        {items && list.length === 0 && (
          <div className="empty">
            <span className="ic"><IconHeart size={34} /></span>
            <h3>{t.fav_empty}</h3>
            <p className="muted">{t.fav_empty_sub}</p>
            <Link className="btn btn-primary" style={{ marginTop: 22 }} to="/search">{t.search}</Link>
          </div>
        )}
        <div className="fav-grid">
          {list.slice(0, shown).map((c) => <div key={c.id} data-reveal><ListingCard c={c} compact={window.innerWidth <= 560} /></div>)}
        </div>
        {list.length > shown && (
          <div className="load-more">
            <button className="btn btn-ghost" onClick={() => setShown((s) => s + 12)}>{t.show_more} · {list.length - shown}<IconChevronDown size={16} /></button>
          </div>
        )}
      </div>
      <Footer />
    </div>
  )
}
