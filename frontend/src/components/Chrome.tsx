import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { motion } from 'motion/react'
import { IconHeart, IconUser, IconMap2, IconCards, IconPlus } from '@tabler/icons-react'
import { useT2 } from '../i18n2'
import { useStore } from '../store'
import { Logo, useSlide } from './ui'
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

function useTabs() {
  const { t, favs } = useStore()
  return [
    { to: '/', icon: IconCards, label: t.nav_feed, match: (p: string) => p === '/' || p.startsWith('/search') },
    { to: '/map', icon: IconMap2, label: t.map, match: (p: string) => p.startsWith('/map') },
    { to: '/favorites', icon: IconHeart, label: t.favorites, match: (p: string) => p.startsWith('/favorites'), badge: favs.size },
    { to: '/profile', icon: IconUser, label: t.profile, match: (p: string) => p.startsWith('/profile') },
  ]
}

/** Vertical navigation for the desktop rail (feed, map). */
export function DeskNav() {
  const loc = useLocation()
  const tabs = useTabs()
  const { t } = useStore()
  const t2 = useT2()
  return (
    <nav className="desk-nav">
      {tabs.map((tab) => {
        const on = tab.match(loc.pathname)
        return (
          <Link key={tab.to} to={tab.to} className={on ? 'on' : ''}>
            <tab.icon size={24} stroke={on ? 2.2 : 1.7} />{tab.label}
            {!!tab.badge && <span className="dot tnum">{tab.badge > 99 ? '99+' : tab.badge}</span>}
          </Link>
        )
      })}
      <Link to="/post" className="desk-post"><IconPlus size={20} stroke={2.4} />{t2.post}</Link>
      <div className="desk-nav-sub">
        <Link to="/districts">{t.nav_districts}</Link>
        <Link to="/faq">{t.nav_faq}</Link>
        <LangSwitch />
      </div>
    </nav>
  )
}

export function Header() {
  const { t, favs, user } = useStore()
  const t2 = useT2()
  const { solid, hidden } = useScrolled()
  const loc = useLocation()
  return (
    <header className={`header solid ${hidden && solid ? 'hidden' : ''}`}>
      <div className="wrap">
        <Link to="/" aria-label="Kvadrat"><Logo /></Link>
        <nav className="nav">
          <NavLink to="/" end className={loc.pathname === '/' ? 'active' : ''}>{t.nav_feed}</NavLink>
          <NavLink to="/map">{t.map}</NavLink>
          <NavLink to="/districts">{t.nav_districts}</NavLink>
          <NavLink to="/faq">{t.nav_faq}</NavLink>
        </nav>
        <div className="header-right">
          <LangSwitch />
          <Link to="/post" className="btn btn-accent hdr-post desk-only"><IconPlus size={18} stroke={2.4} />{t2.post}</Link>
          <Link to="/favorites" className="fav-pill"><IconHeart size={18} stroke={1.8} />{t.favorites} <b className="tnum">{favs.size || ''}</b></Link>
          <Link to="/profile" className={user ? 'avatar' : 'icon-btn'} aria-label={t.profile}>
            {user?.avatar ? <img src={user.avatar} alt="" /> : user ? (user.name || user.username || '?').slice(0, 1).toUpperCase() : <IconUser size={19} stroke={1.8} />}
          </Link>
        </div>
      </div>
    </header>
  )
}

export function BottomNav() {
  const loc = useLocation()
  const tabs = useTabs()
  const t2 = useT2()
  const [slide, arm] = useSlide()
  const item = (tab: ReturnType<typeof useTabs>[number]) => {
    const on = tab.match(loc.pathname)
    return (
      <Link key={tab.to} to={tab.to} className={on ? 'active' : ''} onClick={arm}>
        {on && (slide
          ? <motion.span layoutId={`bn-${slide}`} className="pill-bg" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />
          : <span className="pill-bg" />)}
        <tab.icon size={23} stroke={on ? 2.2 : 1.7} />
        {tab.label}
        {!!tab.badge && <span className="dot">{tab.badge > 99 ? '99+' : tab.badge}</span>}
      </Link>
    )
  }
  const postOn = loc.pathname.startsWith('/post')
  return (
    <nav className="bottom-nav">
      {tabs.slice(0, 2).map(item)}
      <Link to="/post" className={`bn-post ${postOn ? 'active' : ''}`} aria-label={t2.post}>
        <span className="bn-plus"><IconPlus size={24} stroke={2.4} /></span>
        {t2.post}
      </Link>
      {tabs.slice(2).map(item)}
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
