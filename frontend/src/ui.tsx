import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Link } from 'react-router-dom'
import { IconChevronLeft, IconHeart, IconMapPin, IconCircleCheckFilled, IconX } from '@tabler/icons-react'
import type { Card } from './api'
import { NET, cityName, dealName, near, per, price, shortTitle, tinyTitle, size } from './lib'
import { useBack, useOver } from './back'
import { useStore } from './store'

export const Art = ({ n, w, className = '' }: { n: string; w?: number; className?: string }) =>
  <img src={`/art/${n}.webp?v=2`} alt="" className={`art ${className}`} style={w ? { width: w } : undefined} draggable={false} />

export function Heart({ id, className = '' }: { id: number; className?: string }) {
  const { favs, toggleFav } = useStore()
  const on = favs.has(id)
  return (
    <button className={`heart ${on ? 'on' : ''} ${className}`} aria-pressed={on} aria-label={on ? 'Убрать из избранного' : 'В избранное'}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleFav(id) }}>
      <motion.span key={String(on)} initial={{ scale: on ? 0.5 : 1 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 14 }}>
        <IconHeart size={20} stroke={1.8} fill={on ? 'currentColor' : 'none'} />
      </motion.span>
    </button>
  )
}

export function Photo({ src, className = '', eager }: { src?: string; className?: string; eager?: boolean }) {
  const [bad, setBad] = useState(false)
  if (!src || bad) return <div className={`nophoto ${className}`}><Art n="h_zh" /></div>
  return <img src={src} alt="" className={className} referrerPolicy="no-referrer" loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : 'auto'} onError={() => setBad(true)} />
}

export function FlatCard({ c, i = 0 }: { c: Card; i?: number }) {
  return (
    <motion.div className={`flat ${c.color ? 'hot' : ''}`} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '80px' }} transition={{ duration: 0.35, delay: Math.min(i % 8, 5) * 0.04 }}>
      <Link to={`/l/${c.id}`} className="flat-in">
        <div className="flat-ph">
          <Photo src={c.photos[0]} />
          <span className={`tag ${c.deal}`}><Art n="h_phouse" w={16} />{dealName(c.deal)}</span>
          {c.top && <span className="promo">Реклама</span>}
          {c.active === false && <span className="gone">Снято с публикации</span>}
        </div>
        <div className="flat-tx">
          {/* the full title covers the short one; when it does not fit the line, it drops below the edge */}
          <b className="flat-t"><i aria-hidden>{tinyTitle(c.rooms)}{c.m2 && `, ${size(c.m2)} м²`}</i><u /><span>{shortTitle(c)}</span></b>
          <span className="flat-pl"><IconMapPin size={14} /><span>{near(c) ? <><i>{near(c)}</i><i>, {cityName(c.city)}</i></> : cityName(c.city)}</span></span>
          <span className="flat-p"><strong>{price(c.price)}</strong>{c.price != null && <small>{per(c.deal)}</small>}{c.direct && <IconCircleCheckFilled size={17} className="ok" aria-label="Проверено" />}</span>
        </div>
      </Link>
      <Heart id={c.id} />
    </motion.div>
  )
}
export const FlatSkeleton = () => <div className="flat"><div className="flat-ph sk" /><div className="flat-tx"><i className="sk ln" /><i className="sk ln w60" /><i className="sk ln w40" /></div></div>

export function Top({ title, back, right }: { title: ReactNode; back?: string | boolean | (() => void); right?: ReactNode }) {
  const { back: go } = useBack()
  return (
    <header className="top">
      {back && <button className="round" aria-label="Назад" onClick={() => (typeof back === 'function' ? back() : go(typeof back === 'string' ? back : '/'))}><IconChevronLeft size={24} /></button>}
      <h1>{title}</h1>
      <div className="top-r">{right}</div>
    </header>
  )
}

export const Empty = ({ art, title, text, children }: { art: string; title: string; text?: string; children?: ReactNode }) => (
  <motion.div className="empty" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}>
    <Art n={art} w={150} className="sway" /><h2>{title}</h2>{text && <p>{text}</p>}{children}
  </motion.div>
)
export const Failed = ({ retry }: { retry: () => void }) => <Empty art="s_plant" title="Нет связи" text={NET}><button className="btn peach" onClick={retry}>Попробовать снова</button></Empty>

export function Btn({ busy, children, className = 'peach', ...p }: { busy?: boolean; className?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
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
            <div className="sheet-h"><h2>{title}</h2><button className="round flatb" onClick={onClose} aria-label="Закрыть"><IconX size={22} /></button></div>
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
  src ? <img className="ava" src={src} alt="" style={{ width: size, height: size }} /> : <span className="ava" style={{ width: size, height: size, fontSize: size * 0.42 }}>{(name || '?').trim()[0]?.toUpperCase()}</span>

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
