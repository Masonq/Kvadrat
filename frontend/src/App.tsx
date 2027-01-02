import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { IconHeart, IconHome, IconMapPinOff, IconMessage, IconSearch, IconUser } from '@tabler/icons-react'
import { useTrail } from './back'
import { useWide } from './device'
import { useScrollMemory } from './feed'
import { useStore } from './store'
import { Empty, Logo } from './ui'
import { moved } from './fresh'
import Home from './pages/Home'
import Search from './pages/Search'
import Auth from './pages/Auth'
import { Category, ProviderForm, Request, Services, ServicesMine } from './pages/Services'
import { Article, Articles, Legal, Onboarding } from './pages/Info'
import Compare from './pages/Compare'
import { Claim, Reset } from './pages/Links'
import { Favorites, My, Notices, Profile, Searches, Settings } from './pages/Me'
const Flat = lazy(() => import('./pages/Flat'))
const MapPage = lazy(() => import('./pages/MapPage'))
const Post = lazy(() => import('./pages/Post'))
const Admin = lazy(() => import('./pages/Admin'))
const Chats = lazy(() => import('./pages/Chats').then((m) => ({ default: m.Chats })))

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
const MENU = [['/search?deal=rent', 'Снять||жильё'], ['/search?deal=sale', 'Купить'], ['/services', 'Услуги'], ['/articles', 'Полезно знать']]
const MINE = /^\/(my|notices|searches|settings|services\/mine)/
/** The desktop header; on a phone only the home page has one, with the sign and two links. */
function Head() {
  const { badges, user } = useStore()
  const l = useLocation()
  const deal = new URLSearchParams(l.search).get('deal') === 'sale' ? 'sale' : 'rent'
  const on = (to: string) => (to.startsWith('/search') ? l.pathname === '/search' && to.endsWith(deal) : l.pathname.startsWith(to) && !MINE.test(l.pathname))
  const Ic = ({ to, name, dot, children }: { to: string; name: string; dot?: boolean; children: ReactNode }) => (
    <Link to={to} className={`ib tt ${l.pathname.startsWith(to) || (to === '/profile' && MINE.test(l.pathname)) ? 'on' : ''}`} aria-label={dot ? `${name}, есть новые` : name} data-tip={name}>{children}{dot && <em />}</Link>)
  return (
    <header className={`hd ${l.pathname === '/' ? 'at-home' : ''}`}><div>
      <Link to="/" className="logo"><Logo />Kvart</Link>
      <nav className="menu" aria-label="Меню">{MENU.map(([to, t]) => <Link key={to} to={to} className={on(to) ? 'on' : ''} aria-current={on(to) ? 'page' : undefined}>{t}</Link>)}</nav>
      <div className="hd-i"><Ic to="/favorites" name="Избранное"><IconHeart size={23} stroke={1.6} /></Ic><Ic to="/chats" name="Сообщения" dot={badges.chats > 0}><IconMessage size={23} stroke={1.6} /></Ic><Ic to="/profile" name={user ? 'Профиль' : 'Войти'} dot={badges.notices > 0}><IconUser size={23} stroke={1.6} /></Ic></div>
      <Link to="/services" className="btn sm hd-s">Услуги</Link>
      <Link to="/post" className="btn drk sm">Разместить</Link>
    </div></header>
  )
}
const TABS = [['/', 'Главная', IconHome], ['/chats', 'Сообщения', IconMessage], ['/favorites', 'Избранное', IconHeart], ['/profile', 'Профиль', IconUser]] as const
function Tabs() {
  const { badges } = useStore()
  const { pathname: p } = useLocation()
  const find = p === '/search' || p === '/map'
  return (
    <nav className={`tabs ${p === '/map' ? 'bare' : ''}`} aria-label="Меню">
      <div>{TABS.map(([to, name, I]) => {
        const on = to === '/' ? p === '/' : p.startsWith(to) || (to === '/profile' && MINE.test(p)), dot = to === '/chats' ? badges.chats > 0 : to === '/profile' && badges.notices > 0
        return <Link key={to} to={to} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined} aria-label={dot ? `${name}, есть новые` : name}><I size={24} stroke={1.6} />{dot && <em />}<b>{name}</b></Link>
      })}</div>
      <Link to="/search" className={`go ${find ? 'on' : ''}`} aria-current={find ? 'page' : undefined} aria-label="Поиск"><IconSearch size={25} stroke={1.8} /></Link>
    </nav>
  )
}
const Foot = ({ home }: { home: boolean }) => (
  <footer className="ft"><div className="w">
    <div><span className="logo"><Logo />Kvart</span>{!home && <p className="mut">Жильё и мастера в Белграде на русском, сербском и английском.</p>}</div>
    <nav aria-label="Жильё"><b>Жильё</b><Link to="/search?deal=rent">Снять||жильё</Link><Link to="/search?deal=sale">Купить</Link><Link to="/post">Разместить объявление</Link></nav>
    <nav aria-label="Услуги"><b>Услуги</b><Link to="/services">Все мастера</Link><Link to="/services/request">Оставить заявку</Link><Link to="/services/provider">Стать мастером</Link></nav>
    <nav aria-label="Помощь"><b>Помощь</b><Link to="/articles">Полезно знать</Link><Link to="/legal/terms">Соглашение</Link><Link to="/legal/privacy">Конфиденциальность</Link></nav>
  </div></footer>
)
const NOTABS = /^\/(l\/|chats\/.|post|login|reset|claim|admin|services\/(?!mine|request|provider).)/      // these pages have buttons of their own at the bottom
const NOFOOT = /^\/(chats|post|login|reset|claim|admin|map|search)/
const NOHEAD = /^\/admin/

export default function App() {
  const l = useLocation()
  const nav = useNavigate()
  const wide = useWide()
  useScrollMemory()
  useTrail()
  useEffect(() => moved(l.pathname), [l.pathname])
  const p = l.pathname, tabs = !NOTABS.test(p), key = p.startsWith('/chats') ? '/chats' : p
  return (
    <div className={`app ${tabs ? 'has-tabs' : ''}`}>
      {!NOHEAD.test(p) && !(wide && p === '/') && <Head />}      {/* the desktop home page brings its own */}
      <motion.div key={key} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} className="view">
        <Suspense fallback={<Load />}><Routes>
          <Route path="/" element={<Home />} /><Route path="/search" element={<Search />} /><Route path="/map" element={<MapPage />} /><Route path="/l/:id" element={<Flat />} />
          <Route path="/services" element={<Services />} /><Route path="/services/mine" element={<Mine><ServicesMine /></Mine>} /><Route path="/services/request" element={<Mine><Request /></Mine>} /><Route path="/services/provider" element={<Mine><ProviderForm /></Mine>} /><Route path="/services/:cat" element={<Category />} />
          <Route path="/chats/:id?" element={<Mine><Chats /></Mine>} /><Route path="/favorites" element={<Favorites />} />
          <Route path="/profile" element={<Profile />} /><Route path="/my" element={<Mine><My /></Mine>} /><Route path="/post" element={<Mine><Post key="new" /></Mine>} /><Route path="/post/:id" element={<Mine><Post key="edit" /></Mine>} />
          <Route path="/notices" element={<Mine><Notices /></Mine>} /><Route path="/searches" element={<Mine><Searches /></Mine>} /><Route path="/settings" element={<Prefilled />} /><Route path="/login" element={<Auth />} /><Route path="/reset" element={<Reset />} /><Route path="/claim/:code" element={<Claim />} /><Route path="/compare" element={<Compare />} />
          <Route path="/articles" element={<Articles />} /><Route path="/articles/:slug" element={<Article />} /><Route path="/legal/:slug" element={<Legal />} /><Route path="/admin" element={<Admin />} />
          <Route path="*" element={<main className="page"><Empty icon={IconMapPinOff} title="Страница не найдена"><button className="btn drk" onClick={() => nav('/')}>На главную</button></Empty></main>} />
        </Routes></Suspense>
      </motion.div>
      {!NOFOOT.test(p) && <Foot home={p === '/'} />}
      {tabs && <Tabs />}
      <Onboarding />
    </div>
  )
}
