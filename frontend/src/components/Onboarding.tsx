import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { IconBell, IconChevronUp, IconHandFinger, IconHeartFilled, IconRefresh, IconX } from '@tabler/icons-react'
import { api, type Card } from '../api'

/* ------------------------------------------------------------------ */
/* Demo of four onboarding formats on the live feed: /?onb=1..4        */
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

function useRect(sel: string | null, pad = 8, tick = 0) {
  const [r, setR] = useState<R | null>(null)
  useLayoutEffect(() => {
    if (!sel) { setR(null); return }
    let raf = 0
    const upd = () => setR(rectOf(sel, pad))
    upd()
    const t = setTimeout(upd, 400)
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(upd) }
    window.addEventListener('resize', on)
    return () => { clearTimeout(t); window.removeEventListener('resize', on); cancelAnimationFrame(raf) }
  }, [sel, pad, tick])
  return r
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

const MAP_STEPS: Step[] = [
  { target: mapRect, touch: true, gesture: 'pinch', pass: true, t: 'Приближай двумя пальцами', s: 'Разведи пальцы — карта приблизится, сведи — отдалится. Попробуй!', wait: (n) => {
    const h = (e: TouchEvent) => { if (e.touches.length >= 2) setTimeout(n, 900) }
    window.addEventListener('touchstart', h, { passive: true })
    return () => window.removeEventListener('touchstart', h)
  } },
  { target: mapRect, gesture: 'tap', t: 'Круги — это квартиры', s: 'Цифра — сколько квартир рядом, тап приблизит. Тап по цене откроет квартиру.' },
  { target: () => rectOf('.map-tools .chip', 6), t: 'Обведи зону', s: 'Нарисуй пальцем свой район — покажем квартиры только внутри.' },
  { target: () => rectOf('.map-page-count', 6), t: 'Смотри найденное лентой', s: 'Все квартиры с карты — в привычной ленте.' },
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

const FEED_STEPS: Step[] = [
  { target: () => rectOf('.feed-tabs', 6), t: 'Аренда, посуточно, продажа', s: 'Переключай ленту одним тапом.' },
  { target: photoRect, gesture: 'up', pass: true, t: 'Листай вверх', s: 'Следующая квартира — одним свайпом. Попробуй!', wait: (n) => onFeedScroll(() => setTimeout(n, 450)) },
  { target: photoRect, gesture: 'left', pass: true, t: 'Листай вбок', s: 'Здесь все фото квартиры. Попробуй!', wait: (n) => {
    const id = setInterval(() => { const el = document.querySelector('.reel.on .reel-photos') as HTMLElement | null; if (el && el.scrollLeft > 60) { clearInterval(id); setTimeout(n, 350) } }, 120)
    return () => clearInterval(id)
  } },
  { target: photoRect, gesture: 'dtap', pass: true, t: 'Дважды тапни по фото', s: 'Квартира сохранится в избранное.', wait: (n) => {
    let last = 0
    const h = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('.reel-photos')) return; const t = Date.now(); if (t - last < 320) setTimeout(n, 700); last = t }
    window.addEventListener('pointerdown', h)
    return () => window.removeEventListener('pointerdown', h)
  } },
  { target: () => rectOf('.reel.on .reel-side', 6), t: 'Сохранить, карта, поделиться', s: 'Избранное доступно на всех устройствах после входа.' },
  { target: () => rectOf('.reel.on .reel-more', 6), gesture: 'tap', pass: true, t: 'Нажми «Подробнее»', s: 'Цена к рынку района, карта и ссылка на оригинал.', wait: (n) => {
    // continue once the details sheet has been opened and closed again
    let opened = false
    const mo = new MutationObserver(() => {
      const on = document.body.classList.contains('sheet-open')
      if (on) opened = true
      else if (opened) { mo.disconnect(); setTimeout(n, 350) }
    })
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] })
    return () => mo.disconnect()
  } },
  { target: () => rectOf('.feed-filter', 6), t: 'Фильтры и уведомления', s: 'Сохрани поиск — новые квартиры придут в Telegram.' },
  { target: () => rectOf('.bottom-nav a:nth-child(2)', 2), t: 'Карта', s: 'Обведи пальцем район — покажем квартиры только там.' },
]

function Tour({ onDone, steps: all }: { onDone: () => void; steps: Step[] }) {
  const [STEPS] = useState(() => all.filter((x) => !x.touch || isTouch()))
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
  let tipTop = H / 2 - tipH / 2
  let arrow: 'up' | 'down' | null = null
  if (r) {
    const below = H - (r.y + r.h) - M, above = r.y - M
    if (below >= tipH + 14) { tipTop = r.y + r.h + 14; arrow = 'up' }
    else if (above >= tipH + 14) { tipTop = r.y - 14 - tipH; arrow = 'down' }
    else { tipTop = r.y + r.h - tipH - 16 }
  }
  tipTop = Math.max(M + 50, Math.min(tipTop, H - tipH - M))
  const arrowX = r ? Math.min(Math.max(r.x + r.w / 2, 40), W - 40) : W / 2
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
      {r && st.gesture && st.gesture !== 'pinch' && <Finger key={i} kind={st.gesture} x={r.x + r.w / 2} y={st.gesture === 'tap' ? r.y + r.h / 2 + 14 : r.y + r.h / 2} />}
      {r && st.gesture === 'dtap' && (
        <motion.div className="onb-heart" style={{ left: r.x + r.w / 2, top: r.y + r.h / 2 - 70 }} animate={{ scale: [0, 0, 1.2, 1, 0], opacity: [0, 0, 1, 1, 0] }} transition={{ duration: 1.4, repeat: Infinity, times: [0, 0.3, 0.45, 0.8, 1] }}>
          <IconHeartFilled size={72} />
        </motion.div>
      )}

      <AnimatePresence mode="wait">
        <motion.div key={i} ref={tipRef} className="onb-tip" style={{ top: tipTop }}
          initial={{ opacity: 0, y: arrow === 'down' ? 10 : -10, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}
          transition={{ duration: 0.32, ease: EASE, delay: 0.1 }}>
          {arrow && <i className={`onb-arrow ${arrow}`} style={{ left: arrowX - 16 - 8 }} />}
          <div className="onb-tip-h">
            <h4>{st.t}</h4>
            {st.wait && <span className="onb-try">Попробуй</span>}
          </div>
          <p>{st.s}</p>
          <div className="onb-tip-foot">
            <div className="onb-dots">{STEPS.map((_, k) => <motion.i key={k} animate={{ width: k === i ? 18 : 6, opacity: k <= i ? 1 : 0.3 }} transition={{ duration: 0.3 }} />)}</div>
            <button className="onb-ghost" onClick={onDone}>Пропустить</button>
            <button className="onb-next" onClick={next}>{i < STEPS.length - 1 ? 'Дальше' : 'Начать'}</button>
          </div>
        </motion.div>
      </AnimatePresence>
    </motion.div>
  )
}

/* ---------------- 3. Stories (Avito / Instagram style) ---------------- */
function MiniPhone({ kind, photos }: { kind: number; photos: string[] }) {
  const p = (k: number) => photos[k % Math.max(1, photos.length)]
  return (
    <div className="mp">
      <div className="mp-screen">
        {kind === 0 && (
          <motion.div className="mp-col" animate={{ y: ['0%', '0%', '-100%', '-100%', '-200%'] }} transition={{ duration: 4.5, times: [0, 0.25, 0.45, 0.7, 0.9], ease: EASE }}>
            {[0, 1, 2].map((k) => <div key={k} className="mp-card" style={{ backgroundImage: `url(${p(k)})` }}><b>€ {[650, 820, 1100][k]}</b><span>{['Vračar', 'Dorćol', 'Novi Beograd'][k]}</span></div>)}
          </motion.div>
        )}
        {kind === 1 && (
          <>
            <motion.div className="mp-row" animate={{ x: ['0%', '0%', '-100%', '-100%', '-200%'] }} transition={{ duration: 4.5, times: [0, 0.25, 0.45, 0.7, 0.9], ease: EASE }}>
              {[3, 4, 5].map((k) => <div key={k} className="mp-card" style={{ backgroundImage: `url(${p(k)})` }} />)}
            </motion.div>
            <div className="mp-bars">{[0, 1, 2].map((k) => <motion.i key={k} animate={{ opacity: [k === 0 ? 1 : 0.35, k <= 1 ? 1 : 0.35, 1] }} transition={{ duration: 4.5, times: [0, 0.45, 0.9] }} />)}</div>
          </>
        )}
        {kind === 2 && (
          <div className="mp-card" style={{ backgroundImage: `url(${p(1)})` }}>
            <motion.span className="mp-heart" animate={{ scale: [0, 0, 1.3, 1, 1, 0], opacity: [0, 0, 1, 1, 1, 0] }} transition={{ duration: 4.5, times: [0, 0.3, 0.4, 0.5, 0.8, 0.95] }}><IconHeartFilled size={64} /></motion.span>
            <motion.span className="mp-tap" animate={{ scale: [1, 1, 0.8, 1, 0.8, 1], opacity: [0, 1, 1, 1, 1, 0] }} transition={{ duration: 4.5, times: [0, 0.15, 0.25, 0.3, 0.36, 0.5] }}><IconHandFinger size={40} stroke={1.5} /></motion.span>
          </div>
        )}
        {kind === 3 && (
          <div className="mp-card" style={{ backgroundImage: `url(${p(2)})` }}>
            <motion.div className="mp-sheet" animate={{ y: ['100%', '100%', '18%', '18%'] }} transition={{ duration: 4.5, times: [0, 0.25, 0.45, 1], ease: EASE }}>
              <b>€ 820 /мес</b>
              <div className="mp-bar"><motion.i animate={{ left: ['50%', '50%', '28%'] }} transition={{ duration: 4.5, times: [0, 0.5, 0.75], ease: EASE }} /></div>
              <span className="mp-good">−18% к рынку</span>
              <i className="mp-line" /><i className="mp-line s" /><i className="mp-line" />
            </motion.div>
          </div>
        )}
        {kind === 4 && (
          <div className="mp-tg">
            {[0, 1, 2].map((k) => (
              <motion.div key={k} className="mp-msg" initial={{ y: -60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.5 + k * 1.1, type: 'spring', stiffness: 260, damping: 20 }}>
                <IconBell size={16} /><div><b>Новая квартира · € {[700, 760, 690][k]}</b><span>{['Vračar · 2-комн.', 'Zvezdara · 1.5', 'Dorćol · студия'][k]}</span></div>
                <i style={{ backgroundImage: `url(${p(k + 2)})` }} />
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function Stories({ onDone }: { onDone: () => void }) {
  const slides = [
    { t: 'Все квартиры Сербии в одной ленте', s: 'Сайты и Telegram-каналы. Без дублей. Листай вверх.' },
    { t: 'Фото — свайпом вбок', s: 'Тапай по краям или веди пальцем.' },
    { t: 'Понравилась — дважды тапни', s: 'Избранное синхронизируется с Telegram.' },
    { t: 'Честная цена', s: 'Сравниваем с медианой по району — сразу видно, выгодно ли.' },
    { t: 'Новые — первым', s: 'Сохрани поиск, и бот пришлёт квартиру за минуты после публикации.' },
  ]
  const [i, setI] = useState(0)
  const [photos, setPhotos] = useState<string[]>([])
  useEffect(() => { api<{ items: Card[] }>('/api/search', { body: { limit: 8 } }).then((r) => setPhotos(r.items.map((c) => c.photos[0]).filter(Boolean))).catch(() => {}) }, [])
  const next = useCallback(() => (i < slides.length - 1 ? setI(i + 1) : onDone()), [i, onDone, slides.length])
  return (
    <motion.div className="onb-st" initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease: EASE }}>
      <div className="onb-st-bars">
        {slides.map((_, k) => (
          <i key={k}>{k < i ? <b style={{ width: '100%' }} /> : k === i ? (
            <motion.b key={i} initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ duration: 4.5, ease: 'linear' }} onAnimationComplete={next} />
          ) : null}</i>
        ))}
      </div>
      <button className="onb-st-x" onClick={onDone}><IconX size={22} /></button>
      <div className="onb-st-tap l" onClick={() => setI(Math.max(0, i - 1))} />
      <div className="onb-st-tap r" onClick={next} />
      <AnimatePresence mode="wait">
        <motion.div key={i} className="onb-st-slide" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 }} transition={{ duration: 0.4, ease: EASE }}>
          <MiniPhone kind={i} photos={photos} />
          <h2>{slides[i].t}</h2><p>{slides[i].s}</p>
        </motion.div>
      </AnimatePresence>
      {i === slides.length - 1 && <motion.button className="onb-st-go" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} onClick={onDone}>Начать</motion.button>}
    </motion.div>
  )
}

/* ---------------- 4. Contextual hints (non-blocking) ---------------- */
function Hints({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0)
  const more = useRect(step === 2 ? '.reel.on .reel-more' : null, 0, step)
  useEffect(() => {
    const feed = document.querySelector('.feed')
    if (step === 0 && feed) {
      const st = feed.scrollTop
      const h = () => { if (Math.abs(feed.scrollTop - st) > 200) setStep(1) }
      feed.addEventListener('scroll', h, { passive: true }); return () => feed.removeEventListener('scroll', h)
    }
    if (step === 1) {
      const id = setInterval(() => { const s = document.querySelector('.reel.on .reel-photos') as HTMLElement | null; if (s && s.scrollLeft > 60) { clearInterval(id); setStep(2) } }, 150)
      const t = setTimeout(() => setStep(2), 9000)
      return () => { clearInterval(id); clearTimeout(t) }
    }
    if (step === 2) { const t = setTimeout(() => { setStep(3); onDone() }, 7000); return () => clearTimeout(t) }
  }, [step, onDone])
  const H = window.innerHeight
  return (
    <div className="onb-hints">
      <AnimatePresence mode="wait">
        {step === 0 && (
          <motion.div key="a" className="onb-pill center" style={{ top: H * 0.5 }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -30 }} transition={{ duration: 0.4, ease: EASE }}>
            <span className="onb-chev">{[0, 1, 2].map((k) => <motion.i key={k} animate={{ opacity: [0.2, 1, 0.2], y: [4, -2, 4] }} transition={{ duration: 1.2, repeat: Infinity, delay: (2 - k) * 0.15 }}><IconChevronUp size={18} stroke={3} /></motion.i>)}</span>
            Листай вверх
          </motion.div>
        )}
        {step === 1 && (
          <motion.div key="b" className="onb-pill center" style={{ top: H * 0.42 }} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, x: -40 }} transition={{ duration: 0.4, ease: EASE }}>
            <motion.span animate={{ x: [8, -8, 8] }} transition={{ duration: 1.3, repeat: Infinity, ease: 'easeInOut' }}>←</motion.span> Свайп вбок — ещё фото
          </motion.div>
        )}
        {step === 2 && more && (
          <motion.div key="c" className="onb-pill" style={{ left: more.x, top: more.y - 52 }} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: [0, -5, 0] }} exit={{ opacity: 0 }}
            transition={{ opacity: { duration: 0.3 }, y: { duration: 1.4, repeat: Infinity, ease: 'easeInOut' } }}>
            Тут цена к рынку и контакты<i className="onb-pill-tail" />
          </motion.div>
        )}
      </AnimatePresence>
      {step === 2 && more && <motion.i className="onb-glow" style={{ left: more.x - 4, top: more.y - 4, width: more.w + 8, height: more.h + 8 }} animate={{ boxShadow: ['0 0 0 0 rgba(255,45,85,.7)', '0 0 0 14px rgba(255,45,85,0)'] }} transition={{ duration: 1.4, repeat: Infinity }} />}
    </div>
  )
}

/* ---------------- Demo shell ---------------- */
const NAMES = ['Тур', 'Сторис', 'Подсказки']

export function OnboardingDemo() {
  const [v, setV] = useState<number | null>(() => {
    const q = new URLSearchParams(location.search).get('onb')
    if (q) { try { sessionStorage.setItem('kv_onb', q) } catch { /* */ } }
    const s = q || (() => { try { return sessionStorage.getItem('kv_onb') } catch { return null } })()
    return s ? Math.min(3, Math.max(1, Number(s) || 1)) : null
  })
  const [run, setRun] = useState(0)
  const [active, setActive] = useState(true)
  const [menu, setMenu] = useState(false)
  const path = useLocation().pathname
  useEffect(() => { setActive(true); setRun((r) => r + 1) }, [path])
  if (v == null || (path !== '/' && path !== '/map')) return null
  const isMap = path === '/map'
  const done = () => setActive(false)
  const pick = (k: number) => { setMenu(false); setV(k); setActive(true); setRun((r) => r + 1); try { sessionStorage.setItem('kv_onb', String(k)) } catch { /* */ } }
  return createPortal(
    <>
      <AnimatePresence>
        {active && (
          <motion.div key={`${v}-${run}`} className="onb-root" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
            {isMap ? <Tour onDone={done} steps={MAP_STEPS} /> : <>
              {v === 1 && <Tour onDone={done} steps={FEED_STEPS} />}
              {v === 2 && <Stories onDone={done} />}
              {v === 3 && <Hints onDone={done} />}
            </>}
          </motion.div>
        )}
      </AnimatePresence>
      <div className={`onb-switch ${menu ? 'open' : ''}`}>
        <button className="onb-switch-btn" onClick={() => setMenu((m) => !m)}>{v}</button>
        <AnimatePresence>
          {menu && (
            <motion.div className="onb-menu" initial={{ opacity: 0, y: -8, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.96 }} transition={{ duration: 0.2, ease: EASE }}>
              {NAMES.map((n, k) => <button key={k} className={v === k + 1 ? 'on' : ''} onClick={() => pick(k + 1)}><b>{k + 1}</b>{n}</button>)}
              <button onClick={() => pick(v)}><IconRefresh size={16} />Повторить</button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>,
    document.body,
  )
}
