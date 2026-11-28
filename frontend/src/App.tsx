import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import { StoreProvider, useStore } from './store'
import { BottomNav, Header } from './components/Chrome'
import { Toast } from './components/ui'
import { CursorGlow, ScrollTrigger, scrollTop, useSmoothScroll } from './motion'
import { initTg } from './tg'
import Home from './pages/Home'

const Search = lazy(() => import('./pages/Search'))
const Listing = lazy(() => import('./pages/Listing'))
const Favorites = lazy(() => import('./pages/Favorites'))
const Profile = lazy(() => import('./pages/Profile'))
const Districts = lazy(() => import('./pages/Info').then((m) => ({ default: m.Districts })))
const Faq = lazy(() => import('./pages/Info').then((m) => ({ default: m.Faq })))
const VIndex = lazy(() => import('./pages/v/Index'))
const V1 = lazy(() => import('./pages/v/V1'))
const V2 = lazy(() => import('./pages/v/V2'))
const V3 = lazy(() => import('./pages/v/V3'))
const V4 = lazy(() => import('./pages/v/V4'))
const V5 = lazy(() => import('./pages/v/V5'))
const V6 = lazy(() => import('./pages/v/V6'))
const Admin = lazy(() => import('./pages/Info').then((m) => ({ default: m.Admin })))

function Shell() {
  const loc = useLocation()
  const { toastMsg } = useStore()
  useSmoothScroll()

  useEffect(() => {
    if (!loc.pathname.startsWith('/search')) scrollTop()
    const id = requestAnimationFrame(() => ScrollTrigger.refresh())
    return () => cancelAnimationFrame(id)
  }, [loc.pathname])

  const route = loc.pathname === '/' ? 'home' : loc.pathname.split('/')[1]
  useEffect(() => { document.body.className = `route-${route === 'l' ? 'listing' : route}` }, [route])

  return (
    <>
      <Header overlay={route === 'home'} />
      <Suspense fallback={<div style={{ minHeight: '100dvh' }} />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/search" element={<Search />} />
          <Route path="/l/:id" element={<Listing />} />
          <Route path="/favorites" element={<Favorites />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/districts" element={<Districts />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/v" element={<VIndex />} />
          <Route path="/v/1" element={<V1 />} />
          <Route path="/v/2" element={<V2 />} />
          <Route path="/v/3" element={<V3 />} />
          <Route path="/v/4" element={<V4 />} />
          <Route path="/v/5" element={<V5 />} />
          <Route path="/v/6" element={<V6 />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </Suspense>
      <BottomNav />
      <Toast msg={toastMsg} />
      <CursorGlow />
      <div className="grain" aria-hidden />
    </>
  )
}

export default function App() {
  useEffect(() => { initTg() }, [])
  return (
    <BrowserRouter>
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </BrowserRouter>
  )
}
