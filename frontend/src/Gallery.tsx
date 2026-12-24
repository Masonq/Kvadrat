import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import { IconChevronLeft, IconChevronRight, IconX } from '@tabler/icons-react'

/** Black full-screen viewer: swipe, pinch and double-tap zoom, arrows on a computer. */
export function Gallery({ photos, start, onClose }: { photos: string[]; start: number; onClose: (i: number) => void }) {
  const [i, setI] = useState(start)
  const [z, setZ] = useState({ s: 1, x: 0, y: 0 })
  const [drag, setDrag] = useState(0)
  const pts = useRef(new Map<number, { x: number; y: number }>())
  const g = useRef({ d: 0, s: 1, x0: 0, y0: 0, zx: 0, zy: 0, moved: false, tap: 0 })
  const go = (n: number) => { if (n >= 0 && n < photos.length) { setI(n); setZ({ s: 1, x: 0, y: 0 }) } setDrag(0) }
  const at = useRef(i)
  at.current = i
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(at.current); if (e.key === 'ArrowRight') go(at.current + 1); if (e.key === 'ArrowLeft') go(at.current - 1) }
    document.addEventListener('keydown', k)
    document.body.classList.add('lock')
    return () => { document.removeEventListener('keydown', k); document.body.classList.remove('lock') }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { for (const n of [i + 1, i - 1]) if (photos[n]) { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.src = photos[n] } }, [i, photos])
  const dist = () => { const [a, b] = [...pts.current.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
  const down = (e: React.PointerEvent) => {
    (e.currentTarget as Element).setPointerCapture(e.pointerId)
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    g.current = { ...g.current, x0: e.clientX, y0: e.clientY, zx: z.x, zy: z.y, moved: false }
    if (pts.current.size === 2) { g.current.d = dist(); g.current.s = z.s }
  }
  const move = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId)) return
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const dx = e.clientX - g.current.x0, dy = e.clientY - g.current.y0
    if (Math.hypot(dx, dy) > 8) g.current.moved = true
    if (pts.current.size === 2) { setDrag(0); setZ((v) => ({ ...v, s: Math.min(4, Math.max(1, (g.current.s * dist()) / g.current.d)) })) }
    else if (z.s > 1) setZ((v) => ({ ...v, x: g.current.zx + dx, y: g.current.zy + dy }))
    else setDrag(dx)
  }
  const up = (e: React.PointerEvent) => {
    const two = pts.current.size === 2
    pts.current.delete(e.pointerId)
    if (two) { const [p] = pts.current.values(); if (p) g.current = { ...g.current, x0: p.x, y0: p.y, zx: z.x, zy: z.y }; if (z.s < 1.05) setZ({ s: 1, x: 0, y: 0 }); return }
    if (!g.current.moved) { if (Date.now() - g.current.tap < 300) { setZ(z.s > 1 ? { s: 1, x: 0, y: 0 } : { s: 2.4, x: 0, y: 0 }); g.current.tap = 0 } else g.current.tap = Date.now() }
    if (z.s === 1) { if (drag < -60) go(i + 1); else if (drag > 60) go(i - 1); else setDrag(0) }
  }
  return createPortal(
    <motion.div className="gal" role="dialog" aria-modal aria-label="Фотографии" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="gal-area" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <motion.img key={i} src={photos[i]} alt={`Фото ${i + 1}`} referrerPolicy="no-referrer" draggable={false} initial={{ opacity: 0.3 }} animate={{ opacity: 1 }} style={{ x: drag + z.x, y: z.y, scale: z.s }} />
      </div>
      <span className="gal-n">{i + 1} / {photos.length}</span>
      <button className="gal-x" onClick={() => onClose(i)} aria-label="Закрыть"><IconX size={26} /></button>
      {i > 0 && <button className="gal-a l" onClick={() => go(i - 1)} aria-label="Предыдущее фото"><IconChevronLeft size={30} /></button>}
      {i < photos.length - 1 && <button className="gal-a r" onClick={() => go(i + 1)} aria-label="Следующее фото"><IconChevronRight size={30} /></button>}
    </motion.div>, document.body)
}
