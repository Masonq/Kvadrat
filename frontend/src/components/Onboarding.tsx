import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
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

/* ---------------- 1. Interactive: learn by doing ---------------- */
function Interactive({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0)
  const steps = [
    { kind: 'up' as const, t: 'Листай вверх', s: 'Следующая квартира — одним свайпом' },
    { kind: 'left' as const, t: 'Листай вбок', s: 'Все фото этой квартиры' },
    { kind: 'dtap' as const, t: 'Дважды тапни', s: 'Квартира сохранится в избранное' },
    { kind: 'tap' as const, t: 'Нажми «Подробнее»', s: 'Цена к рынку, карта и контакты' },
  ]
  const more = useRect(step === 3 ? '.reel.on .reel-more' : null, 6, step)
  // advance when the user actually performs the gesture
  useEffect(() => {
    const feed = document.querySelector('.feed')
    if (step === 0 && feed) {
      const st = feed.scrollTop
      const h = () => { if (Math.abs(feed.scrollTop - st) > 200) setStep(1) }
      feed.addEventListener('scroll', h, { passive: true }); return () => feed.removeEventListener('scroll', h)
    }
    if (step === 1) {
      const id = setInterval(() => {
        const s = document.querySelector('.reel.on .reel-photos') as HTMLElement | null
        if (s && s.scrollLeft > 60) { clearInterval(id); setStep(2) }
      }, 150)
      return () => clearInterval(id)
    }
    if (step === 2) {
      let last = 0
      const h = (e: PointerEvent) => {
        if (!(e.target as HTMLElement).closest('.reel-photos')) return
        const n = Date.now(); if (n - last < 320) setTimeout(() => setStep(3), 650); last = n
      }
      window.addEventListener('pointerdown', h); return () => window.removeEventListener('pointerdown', h)
    }
    if (step === 3) {
      const h = (e: Event) => { if ((e.target as HTMLElement).closest('.reel-more')) { setStep(4); setTimeout(onDone, 1800) } }
      window.addEventListener('click', h, true); return () => window.removeEventListener('click', h, true)
    }
  }, [step, onDone])

  const W = window.innerWidth, H = window.innerHeight
  const cur = steps[step]
  const pos = step === 0 ? { x: W / 2, y: H * 0.52 } : step === 1 ? { x: W / 2, y: H * 0.42 } : step === 2 ? { x: W / 2, y: H * 0.4 } : more ? { x: more.x + more.w / 2, y: more.y + more.h / 2 + 18 } : { x: 80, y: H - 160 }
  return (
    <div className="onb-int">
      <motion.div className="onb-int-dim" animate={{ opacity: step === 3 ? 0.35 : step === 4 ? 0 : 1 }} transition={{ duration: 0.5 }} />
      {step === 3 && more && <motion.div className="onb-ring" style={{ left: more.x, top: more.y, width: more.w, height: more.h }} initial={{ opacity: 0, scale: 1.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.45, ease: EASE }} />}
      <AnimatePresence mode="wait">
        {cur && (
          <motion.div key={step} className="onb-int-cap" style={step === 3 ? { top: (more?.y || H * 0.6) - 130 } : undefined}
            initial={{ opacity: 0, y: 24, filter: 'blur(8px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -20, filter: 'blur(8px)' }}
            transition={{ duration: 0.5, ease: EASE }}>
            <span className="onb-step">{step + 1} / {steps.length}</span>
            <h3>{cur.t}</h3><p>{cur.s}</p>
            <button className="onb-skip" onClick={() => (step < 3 ? setStep(step + 1) : onDone())}>{step < 3 ? 'Дальше' : 'Пропустить'}</button>
          </motion.div>
        )}
      </AnimatePresence>
      {cur && <Finger key={step} kind={cur.kind} x={pos.x} y={pos.y} />}
      {step === 2 && <motion.div className="onb-heart" animate={{ scale: [0, 1.2, 1, 1, 0], opacity: [0, 1, 1, 1, 0] }} transition={{ duration: 1.4, repeat: Infinity, repeatDelay: 0.4, delay: 0.3 }}><IconHeartFilled size={96} /></motion.div>}
      {step === 4 && (
        <motion.div className="onb-done" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 18 }}>
          <b>Готово!</b><span>Теперь ты знаешь всё</span>
        </motion.div>
      )}
    </div>
  )
}

/* ---------------- 2. Spotlight coach marks ---------------- */
function Spotlight({ onDone }: { onDone: () => void }) {
  const steps = [
    { sel: '.feed-tabs', t: 'Аренда, посуточно или продажа', s: 'Переключай ленту одним тапом' },
    { sel: '.reel.on .reel-photos', pad: -40, t: 'Листай фото и квартиры', s: 'Вбок — фото, вверх — следующая квартира' },
    { sel: '.reel.on .reel-side', t: 'Сохрани, найди на карте, поделись', s: 'Избранное доступно на всех устройствах' },
    { sel: '.reel.on .reel-more', t: 'Всё о квартире', s: 'Цена к рынку района, карта и ссылка на оригинал' },
    { sel: '.feed-filter', t: 'Фильтры и уведомления', s: 'Сохрани поиск — новые квартиры придут в Telegram' },
    { sel: '.bottom-nav a:nth-child(2)', t: 'Карта', s: 'Обведи пальцем район — покажем квартиры только там' },
  ]
  const [i, setI] = useState(0)
  const st = steps[i]
  const r = useRect(st.sel, st.pad ?? 8, i)
  const W = window.innerWidth, H = window.innerHeight
  const below = r ? r.y + r.h / 2 < H / 2 : true
  const tipTop = r ? (below ? r.y + r.h + 16 : undefined) : H / 2
  const tipBottom = r && !below ? H - r.y + 16 : undefined
  const arrowX = r ? Math.min(Math.max(r.x + r.w / 2, 36), W - 36) : W / 2
  return (
    <div className="onb-spot" onClick={() => (i < steps.length - 1 ? setI(i + 1) : onDone())}>
      <svg width={W} height={H} className="onb-spot-svg">
        <defs>
          <mask id="onb-hole">
            <rect width={W} height={H} fill="#fff" />
            {r && <motion.rect fill="#000" initial={false} animate={{ x: r.x, y: r.y, width: r.w, height: r.h, rx: Math.min(22, r.h / 2) }} transition={{ duration: 0.55, ease: EASE }} />}
          </mask>
        </defs>
        <rect width={W} height={H} fill="rgba(4,4,8,.74)" mask="url(#onb-hole)" />
        {r && <motion.rect fill="none" stroke="#ff2d55" strokeWidth={2} initial={false} animate={{ x: r.x, y: r.y, width: r.w, height: r.h, rx: Math.min(22, r.h / 2) }} transition={{ duration: 0.55, ease: EASE }} />}
      </svg>
      {r && <motion.i className="onb-pulse" initial={false} animate={{ left: r.x, top: r.y, width: r.w, height: r.h, borderRadius: Math.min(22, r.h / 2) }} transition={{ duration: 0.55, ease: EASE }} />}
      <AnimatePresence mode="wait">
        <motion.div key={i} className="onb-tip" style={{ top: tipTop, bottom: tipBottom }}
          initial={{ opacity: 0, y: below ? -10 : 10, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.35, ease: EASE, delay: 0.12 }} onClick={(e) => e.stopPropagation()}>
          <i className={`onb-arrow ${below ? 'up' : 'down'}`} style={{ left: arrowX - 16 - 8 }} />
          <h4>{st.t}</h4><p>{st.s}</p>
          <div className="onb-tip-foot">
            <div className="onb-dots">{steps.map((_, k) => <motion.i key={k} animate={{ width: k === i ? 18 : 6, opacity: k === i ? 1 : 0.35 }} />)}</div>
            <button className="onb-ghost" onClick={onDone}>Пропустить</button>
            <button className="onb-next" onClick={() => (i < steps.length - 1 ? setI(i + 1) : onDone())}>{i < steps.length - 1 ? 'Дальше' : 'Начать'}</button>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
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
const NAMES = ['Интерактив', 'Спотлайт', 'Сторис', 'Подсказки']

export function OnboardingDemo() {
  const [v, setV] = useState<number | null>(() => {
    const q = new URLSearchParams(location.search).get('onb')
    if (q) { try { sessionStorage.setItem('kv_onb', q) } catch { /* */ } }
    const s = q || (() => { try { return sessionStorage.getItem('kv_onb') } catch { return null } })()
    return s ? Math.min(4, Math.max(1, Number(s) || 1)) : null
  })
  const [run, setRun] = useState(0)
  const [active, setActive] = useState(true)
  const [menu, setMenu] = useState(false)
  if (v == null || location.pathname !== '/') return null
  const done = () => setActive(false)
  const pick = (k: number) => { setMenu(false); setV(k); setActive(true); setRun((r) => r + 1); try { sessionStorage.setItem('kv_onb', String(k)) } catch { /* */ } }
  return createPortal(
    <>
      <AnimatePresence>
        {active && (
          <motion.div key={`${v}-${run}`} className="onb-root" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
            {v === 1 && <Interactive onDone={done} />}
            {v === 2 && <Spotlight onDone={done} />}
            {v === 3 && <Stories onDone={done} />}
            {v === 4 && <Hints onDone={done} />}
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
