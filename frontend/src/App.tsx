import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { IconHeart, IconMail, IconPlus, IconSearch, IconTool } from '@tabler/icons-react'
import { useTrail } from './back'
import { useScrollMemory } from './feed'
import { useStore } from './store'
import { Art, Empty } from './ui'
import Home from './pages/Home'
import Search from './pages/Search'
import Auth from './pages/Auth'
import { Category, ProviderForm, Request, Services, ServicesMine } from './pages/Services'
import { Article, Articles, Legal, Onboarding } from './pages/Info'
import { Claim, Reset } from './pages/Links'
import { Favorites, My, Notices, Profile, Searches, Settings } from './pages/Me'
const Flat = lazy(() => import('./pages/Flat'))
const MapPage = lazy(() => import('./pages/MapPage'))
const Compare = lazy(() => import('./pages/Compare'))
const Post = lazy(() => import('./pages/Post'))
const Admin = lazy(() => import('./pages/Admin'))
const Chats = lazy(() => import('./pages/Chats').then((m) => ({ default: m.Chats })))
const Chat = lazy(() => import('./pages/Chats').then((m) => ({ default: m.Chat })))

const Load = () => <div className="page"><i className="sk ln w40" /><div className="mine sk" /><div className="mine sk" /></div>
function Mine({ children }: { children: ReactNode }) {
  const { user, ready } = useStore()
  const l = useLocation()
  if (!ready) return <Load />
  return user ? children : <Navigate to="/login" replace state={{ back: l.pathname + l.search }} />
}
function Prefilled() {
  const { user, ready } = useStore()
  return ready ? <Settings key={user?.id || 0} /> : <Load />
}
// «Услуги» stands only in the wide menu
const NAV = [['/', 'Главная'], ['/search', 'Поиск'], ['/chats', 'Сообщения'], ['/favorites', 'Избранное'], ['/profile', 'Профиль'], ['/services', 'Услуги']]
function Icon({ i }: { i: number }) {
  return i === 0 ? <Art n="t_home" /> : i === 1 ? <IconSearch size={26} className="green" /> : i === 2 ? <IconMail size={26} /> : i === 3 ? <IconHeart size={26} /> : i === 5 ? <IconTool size={26} /> : <Art n="t_prof" />
}
function Nav() {
  const { badges } = useStore()
  return (
    <nav className="nav" aria-label="Меню"><Link to="/" className="logo"><Art n="h_zh" />Kvart</Link>
      {NAV.map(([to, l], i) => <NavLink key={to} to={to} end={to === '/'} className={to === '/services' ? 'nav-w' : undefined}>{({ isActive }) => <>{isActive && <motion.i layoutId="nav" className="nav-on" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}<span className="nav-i"><Icon i={i} />{i === 2 && badges.chats > 0 && <em aria-label={`Новых: ${badges.chats}`} />}</span><span>{l}</span></>}</NavLink>)}
      <Link to="/post" className="btn peach dsk">Разместить</Link></nav>
  )
}
// steps aside while the person scrolls down, so it never covers what they read; comes back on the way up
function Fab() {
  const [off, setOff] = useState(false)
  useEffect(() => {
    let y = scrollY
    const f = () => { const d = scrollY - y; if (scrollY < 40) setOff(false); else if (Math.abs(d) > 8) setOff(d > 0); else return; y = scrollY }
    addEventListener('scroll', f, { passive: true })
    return () => removeEventListener('scroll', f)
  }, [])
  return <Link to="/post" className={`fab ${off ? 'off' : ''}`} aria-hidden={off} tabIndex={off ? -1 : 0} aria-label="Разместить объявление"><IconPlus size={28} stroke={2.4} /></Link>
}
const FULL = /^\/(chats\/|post|login|reset|claim|admin|map)/

export default function App() {
  const l = useLocation()
  const nav = useNavigate()
  useScrollMemory()
  useTrail()
  const full = FULL.test(l.pathname)
  return (
    <div className={`app ${full ? 'full' : ''}`}>
      <motion.div key={l.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }} className="view">
        <Suspense fallback={<Load />}><Routes>
          <Route path="/" element={<Home />} /><Route path="/search" element={<Search />} /><Route path="/map" element={<MapPage />} /><Route path="/l/:id" element={<Flat />} />
          <Route path="/services" element={<Services />} /><Route path="/services/mine" element={<Mine><ServicesMine /></Mine>} /><Route path="/services/request" element={<Mine><Request /></Mine>} /><Route path="/services/provider" element={<Mine><ProviderForm /></Mine>} /><Route path="/services/:cat" element={<Category />} />
          <Route path="/chats" element={<Mine><Chats /></Mine>} /><Route path="/chats/:id" element={<Mine><Chat /></Mine>} /><Route path="/favorites" element={<Favorites />} />
          <Route path="/profile" element={<Profile />} /><Route path="/my" element={<Mine><My /></Mine>} /><Route path="/post" element={<Mine><Post key="new" /></Mine>} /><Route path="/post/:id" element={<Mine><Post key="edit" /></Mine>} />
          <Route path="/notices" element={<Mine><Notices /></Mine>} /><Route path="/searches" element={<Mine><Searches /></Mine>} /><Route path="/settings" element={<Prefilled />} /><Route path="/login" element={<Auth />} /><Route path="/reset" element={<Reset />} /><Route path="/claim/:code" element={<Claim />} /><Route path="/compare" element={<Compare />} />
          <Route path="/articles" element={<Articles />} /><Route path="/articles/:slug" element={<Article />} /><Route path="/legal/:slug" element={<Legal />} /><Route path="/admin" element={<Admin />} />
          <Route path="*" element={<main className="page"><Empty art="h_zh" title="Страница не найдена"><button className="btn peach" onClick={() => nav('/')}>На главную</button></Empty></main>} />
        </Routes></Suspense>
      </motion.div>
      {/^\/(search)?$/.test(l.pathname) && <Fab />}
      <Nav />
      <Onboarding />
    </div>
  )
}
