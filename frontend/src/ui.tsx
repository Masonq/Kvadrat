import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Link } from 'react-router-dom'
import { IconChevronLeft, IconCircleCheck, IconHeart, IconHome, IconPhoto, IconWifiOff, IconX } from '@tabler/icons-react'
import type { Card } from './api'
import { NET, PICS, ago, line, per, price, spot } from './lib'
import { useBack, useOver } from './back'
import { useStore } from './store'

export const Logo = ({ s = 30 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 30 30" aria-hidden><rect width="30" height="30" rx="7" fill="#AF3A22" /><path d="M10.2 7.5v15M20.6 7.5l-9.4 8.6M13.9 13.8l7.1 8.7" fill="none" stroke="#fff" strokeWidth="3.3" /></svg>
)
export const Ok = () => <span className="ok"><IconCircleCheck size={18} stroke={1.7} />Проверено</span>
export const Credit = () => <span className="crdt">© OpenStreetMap, Overture Maps</span>

export function Heart({ id, className = '', children }: { id: number; className?: string; children?: (on: boolean) => ReactNode }) {
  const { favs, toggleFav } = useStore()
  const on = favs.has(id)
  return (
    <button type="button" className={`${className || 'hrt'} ${on ? 'on' : ''}`} aria-pressed={on} aria-label={on ? 'Убрать из избранного' : 'В избранное'} onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleFav(id) }}>
      <IconHeart size={22} stroke={1.7} fill={on ? 'currentColor' : 'none'} />{children?.(on)}
    </button>
  )
}

/** No picture: the piece of the map with its district, or a thin icon. */
export function Photo({ src, className = '', eager, area }: { src?: string; className?: string; eager?: boolean; area?: string | null }) {
  const [bad, setBad] = useState('')
  if (!src || bad === src) return area && PICS[area] ? <img src={`/art/${PICS[area]}.webp`} alt="" className={className} loading="lazy" draggable={false} /> : <div className={`nophoto ${className}`}><IconPhoto size={34} stroke={1.3} /></div>
  return <img src={src} alt="" className={className} referrerPolicy="no-referrer" draggable={false} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : 'auto'} onError={() => setBad(src)} />
}

const HOVER = matchMedia('(hover:hover)').matches
/** Photos of a card: a finger swipes them, a mouse moving over them turns them. */
function Shots({ c }: { c: Card }) {
  const [i, setI] = useState(0)
  const [live, setLive] = useState(false)      // the other photos are asked for only when somebody touches the card
  const l = c.photos.slice(0, 8), many = l.length > 1
  const wake = () => { if (!live) { setLive(true); if (HOVER) l.slice(1).forEach((u) => { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.src = u }) } }
  const bars = many && <span className="brs" aria-hidden>{l.map((u, n) => <i key={u} className={n === i ? 'on' : ''} />)}</span>
  if (HOVER) return (
    <div className="shots" onMouseEnter={wake} onMouseLeave={() => setI(0)} onMouseMove={many ? (e) => { const b = e.currentTarget.getBoundingClientRect(); setI(Math.max(0, Math.min(l.length - 1, Math.floor(((e.clientX - b.left) / b.width) * l.length)))) } : undefined}>
      <Photo src={l[i]} area={c.district} />{bars}{many && <span className="cnt">{i + 1}/{l.length}</span>}</div>
  )
  return (
    <div className="shots"><div className="hs" onTouchStart={wake} onScroll={(e) => { const n = Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth); if (n !== i) setI(n) }}>
      {l.length ? l.map((u, n) => (n === 0 || live ? <Photo key={u} src={u} /> : <i key={u} className="ph0" />)) : <Photo area={c.district} />}</div>{bars}</div>
  )
}

export function FlatCard({ c, when, on, onOver }: { c: Card; i?: number; when?: boolean; on?: boolean; onOver?: (c: Card | null) => void }) {
  return (
    <article className={`crd ${on ? 'on' : ''} ${c.color ? 'hot' : ''}`} onMouseEnter={onOver && (() => onOver(c))} onMouseLeave={onOver && (() => onOver(null))}>
      <Link to={`/l/${c.id}`} aria-label={`${price(c.price)}, ${line(c)}, ${spot(c)}`}>
        <div className="ph"><Shots c={c} />{c.top && <span className="promo">Реклама</span>}{c.active === false && <span className="gone">Снято с публикации</span>}</div>
        <div className="t">
          <span className="sbw"><span className="pr">{price(c.price)}{c.price != null && <small> {per(c.deal)}</small>}</span>{c.direct && <Ok />}</span>
          <span className="el">{line(c)}</span>
          <span className="sbw mut"><span className="el">{spot(c)}</span>{when && <small className="when">{ago(c.posted_at)}</small>}</span>
        </div>
      </Link>
      <Heart id={c.id} />
    </article>
  )
}
export const FlatSkeleton = () => <div className="crd"><div className="ph sk"><div className="shots" /></div><div className="t"><i className="sk ln w40" /><i className="sk ln w60" /><i className="sk ln w60" /></div></div>

export function Top({ title, back, right }: { title: ReactNode; back?: string | boolean | (() => void); right?: ReactNode }) {
  const { back: go } = useBack()
  return (
    <header className={`top ${back ? 'bk' : ''}`}>
      {back && <button className="ib" aria-label="Назад" onClick={() => (typeof back === 'function' ? back() : go(typeof back === 'string' ? back : '/'))}><IconChevronLeft size={24} /></button>}
      <h1>{title}</h1>
      <div className="top-r">{right}</div>
    </header>
  )
}

export const Empty = ({ icon: I = IconHome, title, text, children }: { icon?: typeof IconHome; title: string; text?: string; children?: ReactNode }) => (
  <div className="empty"><I size={40} stroke={1.3} /><h2>{title}</h2>{text && <p>{text}</p>}{children}</div>
)
export const Failed = ({ retry }: { retry: () => void }) => <Empty icon={IconWifiOff} title="Нет связи" text={NET}><button className="btn drk" onClick={retry}>Попробовать снова</button></Empty>

export function Btn({ busy, children, className = 'pri', ...p }: { busy?: boolean; className?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...p} disabled={p.disabled || busy} aria-busy={busy} className={`btn ${className}`}>{busy ? <i className="spin" /> : children}</button>
}

/** Bottom sheet on phones, dialog on wide screens. */
export function Sheet({ open, onClose, title, children, foot }: { open: boolean; onClose: () => void; title: string; children: ReactNode; foot?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useOver(open, onClose)
  useEffect(() => {
    if (!open) return
    const was = document.activeElement as HTMLElement | null
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', k)
    document.body.classList.add('lock')
    box.current?.focus()
    return () => { document.removeEventListener('keydown', k); document.body.classList.remove('lock'); was?.focus?.() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div ref={box} tabIndex={-1} role="dialog" aria-modal aria-label={title} className="sheet" onClick={(e) => e.stopPropagation()}
            initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 34 }}>
            <div className="sheet-h"><h2>{title}</h2><button className="ib" onClick={onClose} aria-label="Закрыть"><IconX size={22} /></button></div>
            <div className="sheet-b">{children}</div>
            {foot && <div className="sheet-f">{foot}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>, document.body)
}

export function Field({ label, err, hint, children }: { label: string; err?: string | false | null; hint?: string; children: ReactNode }) {
  return <label className={`field ${err ? 'bad' : ''}`}><span>{label}</span>{children}{err ? <em role="alert">{err}</em> : hint ? <small>{hint}</small> : null}</label>
}
export const Switch = ({ on, set, label, text }: { on: boolean; set: (v: boolean) => void; label: string; text?: string }) => (
  <button type="button" className="switch" role="switch" aria-checked={on} onClick={() => set(!on)}><span>{label}{text && <small>{text}</small>}</span><i /></button>
)
export const Avatar = ({ src, name, size = 48 }: { src?: string | null; name?: string | null; size?: number }) =>
  src ? <img className="ava" src={src} alt="" style={{ width: size, height: size }} /> : <span className="ava" aria-hidden style={{ width: size, height: size, fontSize: size * 0.37 }}>{(name || '?').trim()[0]?.toUpperCase()}</span>

export function useLoad<T>(f: () => Promise<T>, deps: unknown[]) {
  const [d, setD] = useState<T | null>(null)
  const [err, setErr] = useState<unknown>(null)
  const [n, setN] = useState(0)
  useEffect(() => {
    let live = true
    setErr(null)
    f().then((r) => live && setD(r)).catch((e) => live && setErr(e))
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n])
  return { d, setD, err, reload: () => setN((x) => x + 1) }
}
export const useTitle = (t: string) => useEffect(() => { document.title = t ? `${t} · Kvart` : 'Kvart: жильё и услуги в Белграде' }, [t])
