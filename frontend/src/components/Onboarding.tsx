import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { useStore } from '../store'
import { AnimatePresence, motion } from 'motion/react'
import { IconHandFinger, IconHeartFilled } from '@tabler/icons-react'

/* ------------------------------------------------------------------ */
/* First-visit guided tours (feed, map). Replay with ?tour or Profile.  */
/* ------------------------------------------------------------------ */

type R = { x: number; y: number; w: number; h: number }
const EASE = [0.32, 0.72, 0, 1] as const

function rectOf(sel: string, pad = 8): R | null {
  const el = document.querySelector(sel) as HTMLElement | null
  if (!el) return null
  const b = el.getBoundingClientRect()
  if (!b.width) return null
  return { x: b.left - pad, y: b.top - pad, w: b.width + pad * 2, h: b.height + pad * 2 }
}

/** Finger that performs a gesture in a loop. */
function Finger({ kind, x, y }: { kind: 'up' | 'left' | 'dtap' | 'tap'; x: number; y: number }) {
  const path = kind === 'up' ? { y: [70, -90], x: [0, 0] } : kind === 'left' ? { x: [70, -80], y: [0, 0] } : { x: [0, 0], y: [0, 0] }
  const scale = kind === 'dtap' ? [1, 0.82, 1, 0.82, 1, 1] : kind === 'tap' ? [1, 0.8, 1, 1] : [1, 0.9, 0.9, 1]
  return (
    <div className="onb-finger-wrap" style={{ left: x, top: y }}>
      {(kind === 'up' || kind === 'left') && (
        <motion.i className={`onb-trail ${kind}`} initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0.9, 0], scaleY: kind === 'up' ? [0.2, 1, 1] : 1, scaleX: kind === 'left' ? [0.2, 1, 1] : 1 }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut', times: [0, 0.6, 1] }} />
      )}
      {(kind === 'dtap' || kind === 'tap') && [0, 0.28].slice(0, kind === 'dtap' ? 2 : 1).map((d) => (
        <motion.i key={d} className="onb-ripple" animate={{ scale: [0.3, 1.6], opacity: [0.8, 0] }}
          transition={{ duration: 0.7, delay: d, repeat: Infinity, repeatDelay: 1.1 - d }} />
      ))}
      <motion.div className="onb-finger" animate={{ ...path, scale, opacity: [0, 1, 1, 0] }}
        transition={{ duration: kind === 'up' || kind === 'left' ? 1.6 : 1.4, repeat: Infinity, ease: [0.45, 0, 0.2, 1], times: kind === 'dtap' ? undefined : undefined }}>
        <IconHandFinger size={54} stroke={1.4} />
      </motion.div>
    </div>
  )
}

/* ---------------- 1. Tour: spotlight + learn-by-doing ---------------- */
type Step = {
  target: () => R | null
  t: string; s: string
  gesture?: 'up' | 'left' | 'dtap' | 'tap' | 'pinch'
  /** finger position across the target, 0..1 (default centre) */
  fx?: number
  /** only on touch devices (phones, tablets) */
  touch?: boolean
  /** resolves when the user performs the action */
  wait?: (next: () => void) => () => void
  pass?: boolean
}

const vh = () => window.innerHeight
const isTouch = () => window.matchMedia('(hover: none), (pointer: coarse)').matches

/** Map area minus the top tabs and bottom nav. */
function mapRect(): R | null {
  const m = document.querySelector('.map-page-map') as HTMLElement | null
  if (!m) return null
  const b = m.getBoundingClientRect()
  return { x: b.left + 40, y: b.top + b.height * 0.3, w: b.width - 80, h: b.height * 0.36 }
}

/** Two fingers spreading apart. */
function Pinch({ x, y }: { x: number; y: number }) {
  const t = { duration: 1.6, repeat: Infinity, ease: [0.45, 0, 0.2, 1] as const }
  return (
    <div className="onb-finger-wrap" style={{ left: x, top: y }}>
      <motion.div className="onb-finger" animate={{ x: [-6, -60], y: [6, 60], opacity: [0, 1, 1, 0] }} transition={t}><IconHandFinger size={50} stroke={1.4} style={{ rotate: '200deg' }} /></motion.div>
      <motion.div className="onb-finger" animate={{ x: [6, 60], y: [-6, -60], opacity: [0, 1, 1, 0] }} transition={t}><IconHandFinger size={50} stroke={1.4} style={{ rotate: '20deg' }} /></motion.div>
    </div>
  )
}

const MAP_STEPS = (): Step[] => [
  { target: mapRect, touch: true, gesture: 'pinch', pass: true, t: L.pinch_t, s: L.pinch_s, wait: (n) => {
    const h = (e: TouchEvent) => { if (e.touches.length >= 2) setTimeout(n, 900) }
    window.addEventListener('touchstart', h, { passive: true })
    return () => window.removeEventListener('touchstart', h)
  } },
  { target: mapRect, gesture: 'tap', t: L.circ_t, s: L.circ_s },
  { target: () => rectOf('.map-tools .chip', 6), t: L.lasso_t, s: L.lasso_s_touch },
  { target: () => rectOf('.map-page-count', 6), t: L.asfeed_t, s: L.asfeed_s },
]

/** Photo area of the active reel, measured once per tour so the hole and the tooltip never jump while swiping. */
let photoCache: R | null = null
function photoRect(): R | null {
  if (photoCache) return photoCache
  photoCache = measurePhoto()
  return photoCache
}
function measurePhoto(): R | null {
  const reel = document.querySelector('.reel.on') as HTMLElement | null
  if (!reel) return null
  const rb = reel.getBoundingClientRect()
  const bars = document.querySelector('.reel.on .reel-bars, .feed-top') as HTMLElement | null
  const info = document.querySelector('.reel.on .reel-info') as HTMLElement | null
  const side = document.querySelector('.reel.on .reel-side') as HTMLElement | null
  const top = (bars ? bars.getBoundingClientRect().bottom : rb.top + 70) + 14
  const bottom = Math.min(info ? info.getBoundingClientRect().top : rb.bottom - 200, side ? side.getBoundingClientRect().top : Infinity) - 12
  return { x: rb.left + 14, y: top, w: rb.width - 28, h: Math.max(120, bottom - top) }
}

/** Advances once a different reel becomes the active one (robust to scroll-snap and momentum). */
const onFeedScroll = (next: () => void) => {
  const id0 = (document.querySelector('.reel.on') as HTMLElement | null)?.dataset.id
  const t = setInterval(() => {
    const id = (document.querySelector('.reel.on') as HTMLElement | null)?.dataset.id
    if (id && id !== id0) { clearInterval(t); setTimeout(next, 450) }
  }, 150)
  return () => clearInterval(t)
}

const TX = {
"ru": {
"pinch_t": "Приближай двумя пальцами",
"pinch_s": "Разведи пальцы — карта приблизится, сведи — отдалится. Попробуй!",
"circ_t": "Круги — это квартиры",
"circ_s": "Цифра — сколько квартир рядом, тап приблизит. Тап по цене откроет квартиру.",
"lasso_t": "Обведи зону",
"lasso_s_touch": "Нарисуй пальцем свой район — покажем квартиры только внутри.",
"lasso_s_mouse": "Нарисуй мышкой свой район — покажем квартиры только внутри.",
"asfeed_t": "Смотри найденное лентой",
"asfeed_s": "Все квартиры с карты — в привычной ленте.",
"tabs_t": "Аренда, посуточно, продажа",
"tabs_s_touch": "Переключай ленту одним тапом.",
"tabs_s_mouse": "Переключай ленту одним кликом.",
"up_t": "Листай вверх",
"up_s": "Следующая квартира — одним свайпом. Попробуй!",
"wheel_t": "Крути колесо или жми ↓",
"wheel_s": "Следующая квартира — одним движением. Попробуй!",
"left_t": "Листай вбок",
"left_s": "Здесь все фото квартиры. Попробуй!",
"edge_t": "Кликни по правому краю фото",
"edge_s": "Так листаются все фото квартиры. Попробуй!",
"dtap_t": "Дважды тапни по фото",
"dclick_t": "Дважды кликни по фото",
"dtap_s": "Квартира сохранится в избранное.",
"side_t": "Сохранить, карта, поделиться",
"side_s": "Избранное доступно на всех устройствах после входа.",
"panel_t": "Справа — всё о квартире",
"panel_s": "Цена к рынку района, карта, похожие и ссылка на оригинал.",
"more_t": "Нажми «Подробнее»",
"more_s": "Цена к рынку района, карта и ссылка на оригинал.",
"filt_t": "Фильтры и уведомления",
"filt_s": "Сохрани поиск — новые квартиры придут в Telegram.",
"map_t": "Карта",
"map_s_touch": "Обведи пальцем район — покажем квартиры только там.",
"map_s_mouse": "Обведи район мышкой — покажем квартиры только там.",
"post_t": "Разместить квартиру",
"post_s": "Сдаёте или продаёте? Объявление за 2 минуты, бесплатно — с фото, картой и контактами.",
"try": "Попробуй",
"next": "Дальше",
"start": "Начать",
"skip": "Пропустить"
},
"sr": {
"pinch_t": "Zumiraj sa dva prsta",
"pinch_s": "Raširi prste — mapa se približava, skupi — udaljava. Probaj!",
"circ_t": "Krugovi su stanovi",
"circ_s": "Broj — koliko stanova je u blizini, dodir približava. Dodir na cenu otvara stan.",
"lasso_t": "Ocrtaj zonu",
"lasso_s_touch": "Nacrtaj prstom svoj kraj — prikazaćemo stanove samo unutar njega.",
"lasso_s_mouse": "Nacrtaj mišem svoj kraj — prikazaćemo stanove samo unutar njega.",
"asfeed_t": "Pogledaj kao feed",
"asfeed_s": "Svi stanovi sa mape — u poznatom feedu.",
"tabs_t": "Izdavanje, na dan, prodaja",
"tabs_s_touch": "Promeni feed jednim dodirom.",
"tabs_s_mouse": "Promeni feed jednim klikom.",
"up_t": "Prevuci nagore",
"up_s": "Sledeći stan — jednim potezom. Probaj!",
"wheel_t": "Okreni točkić ili pritisni ↓",
"wheel_s": "Sledeći stan — jednim pokretom. Probaj!",
"left_t": "Prevuci u stranu",
"left_s": "Ovde su sve fotografije stana. Probaj!",
"edge_t": "Klikni na desnu ivicu fotografije",
"edge_s": "Tako se listaju sve fotografije. Probaj!",
"dtap_t": "Dodirni fotografiju dvaput",
"dclick_t": "Klikni dvaput na fotografiju",
"dtap_s": "Stan će se sačuvati u omiljene.",
"side_t": "Sačuvaj, mapa, podeli",
"side_s": "Omiljeni su dostupni na svim uređajima posle prijave.",
"panel_t": "Desno — sve o stanu",
"panel_s": "Cena u odnosu na tržište, mapa, slični i link ka originalu.",
"more_t": "Pritisni «Detaljnije»",
"more_s": "Cena u odnosu na tržište, mapa i link ka originalu.",
"filt_t": "Filteri i obaveštenja",
"filt_s": "Sačuvaj pretragu — novi stanovi stižu u Telegram.",
"map_t": "Mapa",
"map_s_touch": "Ocrtaj prstom kraj — prikazaćemo stanove samo tamo.",
"map_s_mouse": "Ocrtaj kraj mišem — prikazaćemo stanove samo tamo.",
"post_t": "Objavi stan",
"post_s": "Izdajete ili prodajete? Oglas za 2 minuta, besplatno — sa slikama, mapom i kontaktima.",
"try": "Probaj",
"next": "Dalje",
"start": "Počni",
"skip": "Preskoči"
},
"en": {
"pinch_t": "Zoom with two fingers",
"pinch_s": "Spread to zoom in, pinch to zoom out. Try it!",
"circ_t": "Circles are apartments",
"circ_s": "The number shows how many are nearby; tap to zoom. Tap a price to open the apartment.",
"lasso_t": "Draw an area",
"lasso_s_touch": "Draw your area with a finger — we show apartments only inside it.",
"lasso_s_mouse": "Draw your area with the mouse — we show apartments only inside it.",
"asfeed_t": "View as a feed",
"asfeed_s": "Everything from the map — in the familiar feed.",
"tabs_t": "Rent, daily, sale",
"tabs_s_touch": "Switch the feed with one tap.",
"tabs_s_mouse": "Switch the feed with one click.",
"up_t": "Swipe up",
"up_s": "Next apartment — one swipe away. Try it!",
"wheel_t": "Scroll or press ↓",
"wheel_s": "Next apartment — one move away. Try it!",
"left_t": "Swipe sideways",
"left_s": "All photos of this apartment. Try it!",
"edge_t": "Click the right edge of the photo",
"edge_s": "That is how you flip through photos. Try it!",
"dtap_t": "Double-tap the photo",
"dclick_t": "Double-click the photo",
"dtap_s": "The apartment goes to your favorites.",
"side_t": "Save, map, share",
"side_s": "Favorites sync across devices after you sign in.",
"panel_t": "On the right — everything about it",
"panel_s": "Price vs. district market, map, similar and the original link.",
"more_t": "Tap «Details»",
"more_s": "Price vs. district market, map and the original link.",
"filt_t": "Filters and alerts",
"filt_s": "Save a search — new apartments arrive in Telegram.",
"map_t": "Map",
"map_s_touch": "Draw an area with your finger — we show apartments only there.",
"map_s_mouse": "Draw an area with the mouse — we show apartments only there.",
"post_t": "Post a flat",
"post_s": "Renting out or selling? A listing in 2 minutes, free — with photos, map and contacts.",
"try": "Try it",
"next": "Next",
"start": "Start",
"skip": "Skip"
}
} as const
type TK = keyof typeof TX.ru
let L: Record<TK, string> = TX.ru

const wide = () => window.innerWidth > 960

const waitSwipeUp = (n: () => void) => onFeedScroll(() => setTimeout(n, 450))
const waitPhotos = (n: () => void) => {
  const id = setInterval(() => { const el = document.querySelector('.reel.on .reel-photos') as HTMLElement | null; if (el && el.scrollLeft > 60) { clearInterval(id); setTimeout(n, 350) } }, 120)
  return () => clearInterval(id)
}
const waitDouble = (n: () => void) => {
  let last = 0
  const h = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('.reel-photos')) return; const t = Date.now(); if (t - last < 320) setTimeout(n, 700); last = t }
  window.addEventListener('pointerdown', h)
  return () => window.removeEventListener('pointerdown', h)
}
const waitDetails = (n: () => void) => {
  // continue once the details sheet has been opened and closed again
  let opened = false
  const mo = new MutationObserver(() => {
    const on = document.body.classList.contains('sheet-open')
    if (on) opened = true
    else if (opened) { mo.disconnect(); setTimeout(n, 350) }
  })
  mo.observe(document.body, { attributes: true, attributeFilter: ['class'] })
  return () => mo.disconnect()
}

/** Feed tour, adapted to the device: gestures on phones/tablets, mouse & keys on PC, side panel on wide screens. */
function feedSteps(): Step[] {
  const touch = isTouch(), big = wide()
  const steps: Step[] = [
    { target: () => rectOf('.feed-tabs', 6), t: L.tabs_t, s: touch ? L.tabs_s_touch : L.tabs_s_mouse },
    touch
      ? { target: photoRect, gesture: 'up', pass: true, t: L.up_t, s: L.up_s, wait: waitSwipeUp }
      : { target: photoRect, pass: true, t: L.wheel_t, s: L.wheel_s, wait: waitSwipeUp },
    touch
      ? { target: photoRect, gesture: 'left', pass: true, t: L.left_t, s: L.left_s, wait: waitPhotos }
      : { target: photoRect, gesture: 'tap', fx: 0.85, pass: true, t: L.edge_t, s: L.edge_s, wait: waitPhotos },
    { target: photoRect, gesture: 'dtap', pass: true, t: touch ? L.dtap_t : L.dclick_t, s: L.dtap_s, wait: waitDouble },
    { target: () => rectOf('.reel.on .reel-side', 6), t: L.side_t, s: L.side_s },
    big
      ? { target: () => rectOf('.feed-panel', -4), t: L.panel_t, s: L.panel_s }
      : { target: () => rectOf('.reel.on .reel-more', 6), gesture: 'tap', pass: true, t: L.more_t, s: L.more_s, wait: waitDetails },
    { target: () => rectOf('.feed-filter', 6), t: L.filt_t, s: L.filt_s },
    { target: () => rectOf(big ? '.feed-rail a[href="/map"]' : '.bottom-nav a[href="/map"]', 2), t: L.map_t, s: touch ? L.map_s_touch : L.map_s_mouse },
    { target: () => rectOf(big ? '.feed-rail .desk-post' : '.bottom-nav .bn-post', 2), t: L.post_t, s: L.post_s },
  ]
  return steps
}

function mapSteps(): Step[] {
  const touch = isTouch()
  return MAP_STEPS().filter((x) => !x.touch || touch).map((x) => (x.s === L.lasso_s_touch && !touch ? { ...x, s: L.lasso_s_mouse } : x))
}

function Tour({ onDone, steps: build }: { onDone: () => void; steps: () => Step[] }) {
  const { lang } = useStore()
  const [STEPS] = useState(() => { L = (TX as Record<string, Record<TK, string>>)[lang] || TX.ru; return build() })
  useState(() => { photoCache = null; return 0 })
  const [i, setI] = useState(0)
  const [r, setR] = useState<R | null>(null)
  const [hidden, setHidden] = useState(false)
  const [tipH, setTipH] = useState(150)
  const tipRef = useCallback((el: HTMLDivElement | null) => { if (el) setTipH(el.offsetHeight) }, [])
  const st = STEPS[i]
  const iRef = useRef(0)
  iRef.current = i
  const doneRef = useRef(onDone)
  doneRef.current = onDone
  // stable across parent re-renders, so pending step listeners are not reset
  const next = useCallback(() => { if (iRef.current >= STEPS.length - 1) doneRef.current(); else setI(iRef.current + 1) }, [STEPS])

  // measure the target (after the feed settles) and keep it in sync
  useLayoutEffect(() => {
    let raf = 0
    const upd = () => { const x = st.target(); if (x) setR(x) }
    upd()
    const t1 = setTimeout(upd, 250), t2 = setTimeout(upd, 700)
    let w0 = window.innerWidth
    // only re-measure on real layout changes (rotation), not when the iOS toolbar collapses mid-swipe
    const on = () => { if (window.innerWidth === w0) return; w0 = window.innerWidth; photoCache = null; cancelAnimationFrame(raf); raf = requestAnimationFrame(upd) }
    window.addEventListener('resize', on)
    return () => { clearTimeout(t1); clearTimeout(t2); cancelAnimationFrame(raf); window.removeEventListener('resize', on); }
  }, [st])

  // each step may advance only once, and never after it has been left (scroll fires many events, timers may be pending)
  useEffect(() => {
    if (!st.wait) return
    let alive = true, fired = false
    const go = () => { if (!alive || fired) return; fired = true; next() }
    const stop = st.wait(go)
    return () => { alive = false; stop() }
  }, [st, next])

  // hide while a sheet is open (step «Подробнее»)
  useEffect(() => {
    const mo = new MutationObserver(() => setHidden(document.body.classList.contains('sheet-open')))
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] })
    return () => mo.disconnect()
  }, [])

  const W = window.innerWidth, H = vh()
  const M = 12
  // tooltip placement: below, above, or inside the hole — always fully on screen
  const TW = Math.min(W - 32, 380)
  let tipTop = H / 2 - tipH / 2
  let tipLeft = (W - TW) / 2
  let arrow: 'up' | 'down' | 'right' | null = null
  if (r) {
    tipLeft = Math.min(Math.max(r.x + r.w / 2 - TW / 2, 16), W - 16 - TW)
    const below = H - (r.y + r.h) - M, above = r.y - M
    if (below >= tipH + 14) { tipTop = r.y + r.h + 14; arrow = 'up' }
    else if (above >= tipH + 14) { tipTop = r.y - 14 - tipH; arrow = 'down' }
    else if (r.x - TW - 18 >= 16) { tipLeft = r.x - TW - 18; tipTop = r.y + r.h / 2 - tipH / 2; arrow = 'right' }
    else { tipTop = r.y + r.h - tipH - 16 }
  }
  tipTop = Math.max(M + 50, Math.min(tipTop, H - tipH - M))
  const arrowX = r ? Math.min(Math.max(r.x + r.w / 2, tipLeft + 28), tipLeft + TW - 28) - tipLeft : TW / 2
  const rx = r ? Math.min(24, r.h / 2) : 0
  const tr = { duration: 0.55, ease: EASE }

  return (
    <motion.div className={`onb-tour ${hidden ? 'off' : ''}`} animate={{ opacity: hidden ? 0 : 1 }} transition={{ duration: 0.25 }}>
      <svg width={W} height={H} className="onb-spot-svg">
        <defs>
          <mask id="onb-hole">
            <rect width={W} height={H} fill="#fff" />
            {r && <motion.rect fill="#000" initial={false} animate={{ x: r.x, y: r.y, width: r.w, height: r.h, rx }} transition={tr} />}
          </mask>
        </defs>
        <rect width={W} height={H} fill="rgba(4,4,8,.72)" mask="url(#onb-hole)" />
        {r && <motion.rect fill="none" stroke="#ff2d55" strokeWidth={2} initial={false} animate={{ x: r.x, y: r.y, width: r.w, height: r.h, rx }} transition={tr} />}
      </svg>
      {r && <motion.i className="onb-pulse" initial={false} animate={{ left: r.x, top: r.y, width: r.w, height: r.h, borderRadius: rx }} transition={tr} />}

      {/* blockers around the hole; the hole itself passes touches through on «try it» steps */}
      {r && (st.pass ? (
        <>
          <i className="onb-block" style={{ left: 0, top: 0, width: W, height: r.y }} />
          <i className="onb-block" style={{ left: 0, top: r.y + r.h, width: W, height: Math.max(0, H - r.y - r.h) }} />
          <i className="onb-block" style={{ left: 0, top: r.y, width: r.x, height: r.h }} />
          <i className="onb-block" style={{ left: r.x + r.w, top: r.y, width: Math.max(0, W - r.x - r.w), height: r.h }} />
        </>
      ) : <i className="onb-block" style={{ inset: 0 }} onClick={next} />)}

      {r && st.gesture === 'pinch' && <Pinch key={i} x={r.x + r.w / 2} y={r.y + r.h / 2} />}
      {r && st.gesture && st.gesture !== 'pinch' && <Finger key={i} kind={st.gesture} x={r.x + r.w * (st.fx ?? 0.5)} y={st.gesture === 'tap' ? r.y + r.h / 2 + 14 : r.y + r.h / 2} />}
      {r && st.gesture === 'dtap' && (
        <motion.div className="onb-heart" style={{ left: r.x + r.w / 2, top: r.y + r.h / 2 - 70 }} animate={{ scale: [0, 0, 1.2, 1, 0], opacity: [0, 0, 1, 1, 0] }} transition={{ duration: 1.4, repeat: Infinity, times: [0, 0.3, 0.45, 0.8, 1] }}>
          <IconHeartFilled size={72} />
        </motion.div>
      )}

      <AnimatePresence mode="wait">
        <motion.div key={i} ref={tipRef} className="onb-tip" style={{ top: tipTop, left: tipLeft, width: TW }}
          initial={{ opacity: 0, y: arrow === 'down' ? 10 : arrow === 'up' ? -10 : 0, x: arrow === 'right' ? -10 : 0, scale: 0.97 }} animate={{ opacity: 1, y: 0, x: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}
          transition={{ duration: 0.32, ease: EASE, delay: 0.1 }}>
          {arrow && <i className={`onb-arrow ${arrow}`} style={arrow === 'right' ? undefined : { left: arrowX - 8 }} />}
          <div className="onb-tip-h">
            <h4>{st.t}</h4>
            {st.wait && <span className="onb-try">{L.try}</span>}
          </div>
          <p>{st.s}</p>
          <div className="onb-tip-foot">
            <div className="onb-dots">{STEPS.map((_, k) => <motion.i key={k} animate={{ width: k === i ? 18 : 6, opacity: k <= i ? 1 : 0.3 }} transition={{ duration: 0.3 }} />)}</div>
            <button className="onb-ghost" onClick={onDone}>{L.skip}</button>
            <button className="onb-next" onClick={next}>{i < STEPS.length - 1 ? L.next : L.start}</button>
          </div>
        </motion.div>
      </AnimatePresence>
    </motion.div>
  )
}

/* ---------------- Shell: once per page, for everyone on first visit ---------------- */
const TOURS: Record<string, { key: string; ready: string; steps: () => Step[] }> = {
  '/': { key: 'kv_tour_feed', ready: '.reel.on .reel-info', steps: feedSteps },
  '/map': { key: 'kv_tour_map', ready: '.map-page-count', steps: mapSteps },
}
const seen = (k: string) => { try { return localStorage.getItem(k) === '1' } catch { return true } }
const markSeen = (k: string) => { try { localStorage.setItem(k, '1') } catch { /* */ } }

/** Clears the «seen» flags so the tours run again (Profile → Help). */
export function resetTours() { Object.values(TOURS).forEach((x) => { try { localStorage.removeItem(x.key) } catch { /* */ } }) }

export function Onboarding() {
  const path = useLocation().pathname
  const cfg = TOURS[path]
  const [run, setRun] = useState<string | null>(null)
  useEffect(() => {
    setRun(null)
    if (!cfg) return
    if (new URLSearchParams(location.search).has('tour')) resetTours()
    // shown once: marked as seen when it starts, so a reload / pull-to-refresh never replays it
    if (seen(cfg.key)) return
    // start once the page content is on screen and nothing else (sheet, login) is open
    let t = 0
    const tick = () => {
      if (document.querySelector(cfg.ready) && !document.body.classList.contains('sheet-open')) t = window.setTimeout(() => { markSeen(cfg.key); setRun(path) }, 700)
      else t = window.setTimeout(tick, 300)
    }
    tick()
    return () => clearTimeout(t)
  }, [path, cfg])
  const done = useCallback(() => { if (cfg) markSeen(cfg.key); setRun(null) }, [cfg])
  return createPortal(
    <AnimatePresence>
      {run === path && cfg && (
        <motion.div key={path} className="onb-root" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
          <Tour onDone={done} steps={cfg.steps} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
