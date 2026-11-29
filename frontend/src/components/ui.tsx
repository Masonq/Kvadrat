import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useDragControls } from 'motion/react'
import { createPortal } from 'react-dom'
import { IconCheck, IconChevronDown, IconX } from '@tabler/icons-react'
import { lockScroll } from '../motion'

export function Logo() {
  return (
    <span className="logo">
      <svg viewBox="0 0 26 26" fill="none" aria-hidden>
        <path d="M3 3h20v20h-9.5V12.5H3z" fill="#fff" />
        <rect x="3" y="16" width="7" height="7" rx="1.6" fill="#ff2d55" />
      </svg>
      kvadrat
    </span>
  )
}

export function Check({ on, onChange, children, right }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode; right?: ReactNode }) {
  return (
    <label className={`check ${on ? 'on' : ''}`} onClick={(e) => { e.preventDefault(); onChange(!on) }}>
      <span className="box">{on && <IconCheck size={14} stroke={3} color="#fff" />}</span>
      <span>{children}</span>
      {right}
    </label>
  )
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`toggle ${on ? 'on' : ''}`} onClick={() => onChange(!on)}>
      <i />
    </button>
  )
}

/**
 * A sliding highlight (pill / underline) that animates ONLY right after the user picks something.
 * A permanently «live» layoutId element also animates every layout shift of the page (data loading, page
 * enter animation) — that is what made the white pill fly across the screen when opening a page.
 */
export function useSlide(): [string | null, () => void] {
  const [uid] = useState(() => Math.random().toString(36).slice(2, 9))
  const [armed, setArmed] = useState(false)
  const tm = useRef(0)
  const arm = () => { setArmed(true); clearTimeout(tm.current); tm.current = window.setTimeout(() => setArmed(false), 700) }
  useEffect(() => () => clearTimeout(tm.current), [])
  return [armed ? uid : null, arm]
}

/** Segmented control with a sliding pill. */
export function Seg<T extends string>({ value, options, onChange, id }: { value: T; options: { v: T; label: ReactNode }[]; onChange: (v: T) => void; id: string }) {
  const [slide, arm] = useSlide()
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.v} type="button" className={value === o.v ? 'on' : ''} onClick={() => { arm(); onChange(o.v) }}>
          {value === o.v && (slide
            ? <motion.span layoutId={`seg-${id}-${slide}`} className="seg-bg" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />
            : <span className="seg-bg" />)}
          {o.label}
        </button>
      ))}
    </div>
  )
}

let openSheets = 0

/**
 * Bottom sheet (centered dialog on desktop). Rendered in a portal above everything,
 * dragged down by its header only so the content scrolls normally.
 */
export function Sheet({ open, onClose, title, children, footer, className = '' }: {
  open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode; className?: string
}) {
  const controls = useDragControls()
  useEffect(() => {
    if (!open) return
    openSheets++
    lockScroll(true)
    document.body.classList.add('sheet-open')
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => {
      openSheets = Math.max(0, openSheets - 1)
      if (!openSheets) { lockScroll(false); document.body.classList.remove('sheet-open') }
      window.removeEventListener('keydown', k)
    }
  }, [open, onClose])
  const desktop = typeof window !== 'undefined' && window.innerWidth > 860
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div key="bd" className="sheet-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }}
          transition={{ duration: 0.3, ease: 'easeOut' }} onClick={onClose} />
      )}
      {open && (
        <motion.div
          key="sheet" className={`sheet ${className}`} role="dialog" aria-modal
          initial={desktop ? { opacity: 0, scale: 0.95, y: 12 } : { y: '100%' }}
          animate={desktop ? { opacity: 1, scale: 1, y: 0 } : { y: 0 }}
          exit={desktop ? { opacity: 0, scale: 0.97, y: 8, pointerEvents: 'none' } : { y: '100%', pointerEvents: 'none' }}
          transition={desktop ? { duration: 0.28, ease: [0.22, 1, 0.36, 1] } : { duration: 0.46, ease: [0.32, 0.72, 0, 1] }}
          style={{ willChange: 'transform' }}
          drag={desktop ? false : 'y'} dragControls={controls} dragListener={false}
          dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.7 }}
          onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 550) onClose() }}
        >
          <div className="sheet-handle" onPointerDown={(e) => controls.start(e)}>
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h3>{title}</h3>
              <button className="sheet-x" onClick={onClose} aria-label="close"><IconX size={18} /></button>
            </div>
          </div>
          <div className="sheet-body" data-lenis-prevent>{children}</div>
          {footer && <div className="sheet-foot">{footer}</div>}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/** Chip that opens a small popover menu. */
export function DropChip({ label, active, children, icon }: { label: ReactNode; active?: boolean; children: (close: () => void) => ReactNode; icon?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])
  return (
    <div className="dropchip" ref={ref}>
      <button type="button" className={`chip ${active ? 'on' : ''}`} onClick={() => setOpen((o) => !o)}>
        {icon}{label}<IconChevronDown size={15} style={{ transition: 'transform .3s', transform: open ? 'rotate(180deg)' : '' }} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="pop" data-lenis-prevent initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.97 }} transition={{ duration: 0.18 }}>
            {children(() => setOpen(false))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function Toast({ msg }: { msg: string | null }) {
  return createPortal(
    <AnimatePresence>
      {msg && (
        <motion.div key="toast" className="toast" initial={{ opacity: 0, y: 20, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10 }}
          transition={{ type: 'spring', stiffness: 500, damping: 34 }}>
          {msg}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
