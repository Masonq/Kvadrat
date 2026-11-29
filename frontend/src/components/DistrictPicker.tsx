import { lazy, Suspense, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { IconMap2, IconX, IconCheck } from '@tabler/icons-react'
import { useStore } from '../store'
import { fmt } from '../i18n'

const DistrictMap = lazy(() => import('./DistrictMap'))
type D = { name: string; lat: number; lng: number; n: number }
const EASE = [0.32, 0.72, 0, 1] as const

/** «На карте» button → full-screen district map revealed from the button (circular wipe), selection syncs live. */
export function DistrictPicker({ city, items, selected, onToggle, onClear }: {
  city: string; items: D[]; selected: string[]; onToggle: (n: string) => void; onClear: () => void
}) {
  const { t } = useStore()
  const [o, setO] = useState<{ x: number; y: number } | null>(null)
  const open = (e: React.MouseEvent<HTMLButtonElement>) => {
    const b = e.currentTarget.getBoundingClientRect()
    setO({ x: b.left + b.width / 2, y: b.top + b.height / 2 })
  }
  const close = () => setO(null)
  const [origin, setOrigin] = useState({ x: 0, y: 0 })
  useEffect(() => { if (o) setOrigin(o) }, [o])
  useEffect(() => {
    if (!o) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [o])
  const R = Math.hypot(window.innerWidth, window.innerHeight)
  const nSel = selected.length

  return (
    <>
      <button type="button" className="dpick-btn" onClick={open}>
        <span className="dpick-ic"><IconMap2 size={17} /></span>{t.on_map}
      </button>
      {createPortal(
        <AnimatePresence>
          {o && (
            <motion.div key="dfull" className="dfull" data-lenis-prevent
              initial={{ clipPath: `circle(18px at ${origin.x || o.x}px ${origin.y || o.y}px)` }}
              animate={{ clipPath: `circle(${R}px at ${o.x}px ${o.y}px)` }}
              exit={{ clipPath: `circle(0px at ${origin.x}px ${origin.y}px)`, opacity: 0, transition: { clipPath: { duration: 0.42, ease: [0.4, 0, 0.9, 0.4] }, opacity: { duration: 0.18, delay: 0.26 } } }}
              transition={{ duration: 0.55, ease: EASE }}>
              <Suspense fallback={<div className="dfull-map lazy-ph" />}>
                <DistrictMap city={city} items={items} selected={selected} onToggle={onToggle} className="dfull-map" />
              </Suspense>

              <motion.div className="dfull-top" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ delay: 0.25, duration: 0.4, ease: EASE }}>
                <div className="dfull-title">
                  <b>{t.districts}</b>
                  <AnimatePresence mode="popLayout">
                    <motion.span key={nSel} className="dfull-n" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={{ type: 'spring', stiffness: 600, damping: 22 }}>
                      {nSel || ''}
                    </motion.span>
                  </AnimatePresence>
                </div>
                <span className="dfull-hint">{t.dmap_hint}</span>
                <button className="dfull-x" onClick={close} aria-label={t.close}><IconX size={20} /></button>
              </motion.div>

              <motion.div className="dfull-bottom" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} transition={{ delay: 0.32, duration: 0.45, ease: EASE }}>
                <div className="dfull-chips">
                  <AnimatePresence initial={false}>
                    {selected.map((n) => (
                      <motion.button layout key={n} className="dfull-chip" onClick={() => onToggle(n)}
                        initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }}
                        transition={{ type: 'spring', stiffness: 500, damping: 30 }}>
                        <IconCheck size={14} stroke={3} />{n}<IconX size={13} className="x" />
                      </motion.button>
                    ))}
                  </AnimatePresence>
                  {!nSel && <span className="dfull-empty">{t.dmap_empty}</span>}
                </div>
                <div className="dfull-actions">
                  {nSel > 0 && <button className="btn btn-ghost" onClick={onClear}>{t.clear}</button>}
                  <button className="btn btn-primary" onClick={close}>{nSel ? fmt(t.dmap_done_n, nSel) : t.dmap_done}</button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  )
}
