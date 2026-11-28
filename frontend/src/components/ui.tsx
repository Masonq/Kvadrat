import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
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

/** Segmented control with a sliding pill. */
export function Seg<T extends string>({ value, options, onChange, id }: { value: T; options: { v: T; label: ReactNode }[]; onChange: (v: T) => void; id: string }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.v} type="button" className={value === o.v ? 'on' : ''} onClick={() => onChange(o.v)}>
          {value === o.v && <motion.span layoutId={`seg-${id}`} className="seg-bg" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return
    lockScroll(true)
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => { lockScroll(false); window.removeEventListener('keydown', k) }
  }, [open, onClose])
  const desktop = typeof window !== 'undefined' && window.innerWidth > 860
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="sheet-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            className="sheet" role="dialog" aria-modal
            initial={desktop ? { opacity: 0, scale: 0.94 } : { y: '100%' }}
            animate={desktop ? { opacity: 1, scale: 1 } : { y: 0 }}
            exit={desktop ? { opacity: 0, scale: 0.96 } : { y: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 40 }}
            drag={desktop ? false : 'y'} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, i) => { if (i.offset.y > 120 || i.velocity.y > 600) onClose() }}
          >
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h3>{title}</h3>
              <button className="icon-btn" onClick={onClose} aria-label="close"><IconX size={18} /></button>
            </div>
            <div className="sheet-body" data-lenis-prevent>{children}</div>
            {footer && <div className="sheet-foot">{footer}</div>}
          </motion.div>
        </>
      )}
    </AnimatePresence>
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
  return (
    <AnimatePresence>
      {msg && (
        <motion.div className="toast" initial={{ opacity: 0, y: 20, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10 }}>
          {msg}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
