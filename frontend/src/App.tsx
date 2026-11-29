import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { StoreProvider, useStore } from './store'
import { BottomNav, Header } from './components/Chrome'
import { Toast } from './components/ui'
import { ScrollTrigger, scrollTop, useSmoothScroll } from './motion'
import { initTg } from './tg'
import Feed from './pages/Feed'
import { Onboarding } from './components/Onboarding'
import { LoginSheet, OnboardSheet } from './components/Auth'

const Search = lazy(() => import('./pages/Search'))
const Listing = lazy(() => import('./pages/Listing'))
const Favorites = lazy(() => import('./pages/Favorites'))
const Profile = lazy(() => import('./pages/Profile'))
const Districts = lazy(() => import('./pages/Info').then((m) => ({ default: m.Districts })))
const Faq = lazy(() => import('./pages/Info').then((m) => ({ default: m.Faq })))
const MapPage = lazy(() => import('./pages/MapPage'))
const Post = lazy(() => import('./pages/Post'))
const My = lazy(() => import('./pages/My'))
const Partner = lazy(() => import('./pages/Partner'))
const Agent = lazy(() => import('./pages/Agent'))
const Privacy = lazy(() => import('./pages/Legal').then((m) => ({ default: () => <m.LegalPage kind="privacy" /> })))
const Terms = lazy(() => import('./pages/Legal').then((m) => ({ default: () => <m.LegalPage kind="terms" /> })))
const Admin = lazy(() => import('./pages/Info').then((m) => ({ default: m.Admin })))

function Shell() {
  const loc = useLocation()
  const { toastMsg } = useStore()
  useSmoothScroll()

  useEffect(() => {
    if (!loc.pathname.startsWith('/search') && loc.pathname !== '/') scrollTop()
    const id = requestAnimationFrame(() => ScrollTrigger.refresh())
    return () => cancelAnimationFrame(id)
  }, [loc.pathname])

  const route = loc.pathname === '/' ? 'feed' : loc.pathname.split('/')[1] === 'l' ? 'listing' : loc.pathname.split('/')[1]
  const immersive = route === 'feed' || route === 'map' || route === 'listing'
  useEffect(() => { document.body.className = `route-${route}${immersive ? ' immersive' : ''}` }, [route, immersive])

  return (
    <>
      {!immersive && <Header />}
      <Suspense fallback={<div style={{ minHeight: '100dvh' }} />}>
        <Routes>
          <Route path="/" element={<Feed />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/search" element={<Search />} />
          <Route path="/l/:id" element={<Listing />} />
          <Route path="/favorites" element={<Favorites />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/districts" element={<Districts />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/post" element={<Post />} />
          <Route path="/post/:id" element={<Post />} />
          <Route path="/my" element={<My />} />
          <Route path="/partner" element={<Partner />} />
          <Route path="/a/:slug" element={<Agent />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <BottomNav />
      <Toast msg={toastMsg} />
      <Onboarding />
      <LoginSheet />
      <OnboardSheet />
    </>
  )
}

export default function App() {
  useEffect(() => {
    initTg()
    try { const r = new URLSearchParams(location.search).get('ref'); if (r && /^[\w-]{3,40}$/.test(r)) localStorage.setItem('kv_ref', r) } catch { /* */ }
  }, [])
  // warm the other screens' code so switching tabs never shows an empty page while a chunk downloads
  useEffect(() => {
    const t = setTimeout(() => {
      import('./pages/Favorites'); import('./pages/Profile'); import('./pages/MapPage'); import('./pages/Listing'); import('./pages/Search')
    }, 1200)
    return () => clearTimeout(t)
  }, [])
  return (
    <BrowserRouter>
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </BrowserRouter>
  )
}
