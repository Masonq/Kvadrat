import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { motion } from 'motion/react'
import { IconHeart, IconSearch, IconUser, IconHome } from '@tabler/icons-react'
import { useStore } from '../store'
import { Logo } from './ui'
import type { Lang } from '../i18n'

export function useScrolled() {
  const [state, setState] = useState({ solid: false, hidden: false })
  useEffect(() => {
    let last = window.scrollY
    const on = () => {
      const y = window.scrollY
      const hidden = y > 280 && y > last + 4 ? true : y < last - 4 ? false : null
      setState((s) => ({ solid: y > 24, hidden: hidden === null ? s.hidden : hidden }))
      last = y
    }
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  return state
}

export function LangSwitch() {
  const { lang, setLang } = useStore()
  return (
    <div className="lang-switch" role="group" aria-label="language">
      {(['sr', 'ru', 'en'] as Lang[]).map((l) => (
        <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>{l.toUpperCase()}</button>
      ))}
    </div>
  )
}

export function Header({ overlay }: { overlay?: boolean }) {
  const { t, favs, user, city } = useStore()
  const { solid, hidden } = useScrolled()
  const loc = useLocation()
  const isOn = (deal: string) => loc.pathname === '/search' && new URLSearchParams(loc.search).get('deal') === deal
  return (
    <header className={`header ${solid || !overlay ? 'solid' : ''} ${hidden ? 'hidden' : ''}`}>
      <div className="wrap">
        <Link to="/" aria-label="Kvadrat"><Logo /></Link>
        <nav className="nav">
          <Link className={isOn('rent') ? 'active' : ''} to={`/search?deal=rent&city=${city}`}>{t.nav_rent}</Link>
          <Link className={isOn('daily') ? 'active' : ''} to={`/search?deal=daily&city=${city}`}>{t.nav_daily}</Link>
          <Link className={isOn('sale') ? 'active' : ''} to={`/search?deal=sale&city=${city}`}>{t.nav_sale}</Link>
          <NavLink to="/districts">{t.nav_districts}</NavLink>
          <NavLink to="/faq">{t.nav_faq}</NavLink>
        </nav>
        <div className="header-right">
          <LangSwitch />
          <Link to="/favorites" className="fav-pill"><IconHeart size={18} stroke={1.8} />{t.favorites} <b className="tnum">{favs.size || ''}</b></Link>
          <Link to="/profile" className={user ? 'avatar' : 'icon-btn'} aria-label={t.profile}>
            {user ? (user.name || user.username || '?').slice(0, 1).toUpperCase() : <IconUser size={19} stroke={1.8} />}
          </Link>
        </div>
      </div>
    </header>
  )
}

export function BottomNav() {
  const { t, favs } = useStore()
  const loc = useLocation()
  const tabs = [
    { to: '/', icon: IconHome, label: t.search, match: (p: string) => p === '/' || p.startsWith('/search') },
    { to: '/favorites', icon: IconHeart, label: t.favorites, match: (p: string) => p.startsWith('/favorites'), badge: favs.size },
    { to: '/profile', icon: IconUser, label: t.profile, match: (p: string) => p.startsWith('/profile') },
  ]
  return (
    <nav className="bottom-nav">
      {tabs.map((tab) => {
        const on = tab.match(loc.pathname)
        const I = on && tab.to === '/' && loc.pathname.startsWith('/search') ? IconSearch : tab.icon
        return (
          <Link key={tab.to} to={tab.to} className={on ? 'active' : ''}>
            {on && <motion.span layoutId="bn-pill" className="pill-bg" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
            <I size={22} stroke={on ? 2.2 : 1.7} />
            {tab.label}
            {!!tab.badge && <span className="dot">{tab.badge > 99 ? '99+' : tab.badge}</span>}
          </Link>
        )
      })}
    </nav>
  )
}

export function Footer() {
  const { t } = useStore()
  return (
    <footer className="footer">
      <div className="wrap">
        <Logo />
        <span>{t.footer}</span>
        <span>© {new Date().getFullYear()} Kvadrat</span>
      </div>
    </footer>
  )
}
