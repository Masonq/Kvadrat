import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, animate, motion, useIsPresent, useMotionValue } from 'motion/react'
import { IconX } from '@tabler/icons-react'
import { useOver } from './back'
import { useWide } from './device'
import { useLock } from './lock'

/** The one character of movement on the site: starts at once, comes to rest softly. In styles.css it is --ease. */
export const EASE: [number, number, number, number] = [0.32, 0.72, 0, 1]
const SPRING = { type: 'spring', stiffness: 300, damping: 34 } as const
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches

interface Props { onClose: () => void; title: string; children: ReactNode; foot?: ReactNode }

/** Bottom sheet on phones, dialog on wide screens. A sheet is closed by the cross, a tap beside it, Esc, «back» or a swipe down. */
export function Sheet({ open, ...p }: Props & { open: boolean }) {
  useOver(open, p.onClose)
  useLock(open)
  return createPortal(<AnimatePresence>{open && <Pane key="sheet" {...p} />}</AnimatePresence>, document.body)
}

const typing = (e: Element | null) => !!e?.matches('textarea,select,input:not([type=range],[type=checkbox],[type=radio],[type=file])')

function Pane({ onClose, title, children, foot }: Props) {
  const veil = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null)
  const shut = useRef(onClose)      // the latest one, not the one from the moment of opening
  shut.current = onClose
  const here = useRef(true)        // false while the sheet is leaving: nothing may pull it back
  const present = useIsPresent()
  here.current = present
  const wide = useWide(), y = useMotionValue(wide ? 60 : 80)

  useEffect(() => {
    const was = document.activeElement as HTMLElement | null
    const k = (e: KeyboardEvent) => e.key === 'Escape' && shut.current()
    document.addEventListener('keydown', k)
    box.current?.focus({ preventScroll: true })
    return () => { document.removeEventListener('keydown', k); was?.focus?.({ preventScroll: true }) }
  }, [])

  // The keyboard of a phone makes the screen shorter in several steps, and a sheet that follows them jumps. So the height is taken once;
  // the keyboard simply covers the lower part. It is taken again only when nobody types and the screen has come to rest.
  useLayoutEffect(() => {
    const v = veil.current!
    const take = () => { v.style.removeProperty('--vh'); v.style.setProperty('--vh', `${v.clientHeight}px`) }
    let t = 0, w = innerWidth
    const later = () => {
      clearTimeout(t)
      if (innerWidth !== w && typing(document.activeElement)) (document.activeElement as HTMLElement).blur()      // turned on its side
      w = innerWidth
      t = window.setTimeout(() => { if (!typing(document.activeElement)) take() }, 400)
    }
    take()
    addEventListener('resize', later)
    v.addEventListener('focusout', later)
    return () => { clearTimeout(t); removeEventListener('resize', later) }
  }, [])

  // Typing. A field in the lower half would be covered by the keyboard: the sheet goes up at once, before it; a field in the upper half moves nothing.
  // When the keyboard is open, Safari cuts everything fixed at the edge of what it thinks is seen, and the page shows under the cut sheet.
  // So while somebody types a white piece lies on the page itself, under the sheet: it is a part of the page and is not cut.
  useEffect(() => {
    if (wide) return
    const b = box.current!, s = body.current!
    let t = 0, white: HTMLElement | null = null
    const go = (to: number) => animate(y, to, { duration: calm() ? 0 : 0.28, ease: EASE })
    const top = () => b.getBoundingClientRect().top
    /** The sheet gets taller or shorter, but what is seen stays where it was. */
    const room = (v: string) => {
      if (s.style.paddingBottom === v) return
      const was = top()
      s.style.paddingBottom = v
      const to = y.get() + was - top()
      y.jump(to)
      b.style.transform = `translateY(${to}px)`      // at once: motion itself writes it a frame later
    }
    const bare = () => { white?.remove(); white = null }
    const on = (e: FocusEvent) => {
      const f = e.target as HTMLElement
      if (!typing(f)) return
      clearTimeout(t)
      const h = veil.current!.clientHeight
      let end = top()
      if (f.getBoundingClientRect().bottom > h * 0.46) {
        room(`${Math.round(h * 0.5)}px`)
        const r = f.getBoundingClientRect(), need = Math.max(0, Math.min(r.bottom - h * 0.46, r.top - 90)), up = Math.min(need, Math.max(0, top() - 40))
        if (up) go(y.get() - up)
        s.scrollTop += need - up
        end = top() - up
      }
      white ??= document.body.appendChild(document.createElement('div'))
      white.className = 'under-w'
      const from = scrollY + end + 30
      white.style.cssText = `position:absolute;z-index:59;left:0;right:0;top:${from}px;height:${Math.max(0, Math.min(document.documentElement.scrollHeight - from, innerHeight * 2))}px;background:#fff`
    }
    const off = (e: FocusEvent) => {
      if (!typing(e.target as Element)) return
      clearTimeout(t)
      if (b.dataset.led) bare()      // the sheet is leaving under a finger, the page comes back at once
      t = window.setTimeout(() => {
        if (!here.current || (typing(document.activeElement) && b.contains(document.activeElement))) return
        room('')
        if (!b.dataset.led) go(0)
        t = window.setTimeout(bare, 400)      // the keyboard has gone by then
      }, 60)
    }
    b.addEventListener('focusin', on)
    b.addEventListener('focusout', off)
    return () => { clearTimeout(t); bare(); b.removeEventListener('focusin', on); b.removeEventListener('focusout', off) }
  }, [wide, y])
  useEffect(() => { if (!present) document.querySelectorAll('.under-w').forEach((e) => e.remove()) }, [present])

  // A finger going down takes the sheet with it, unless it leads a slider or there is something above to scroll to
  useEffect(() => {
    if (wide) return
    const b = box.current!
    let x0 = 0, y0 = 0, from = 0, mode: '' | 'no' | 'led' = '', last: [number, number][] = []
    const start = (e: TouchEvent) => { const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; mode = e.touches.length > 1 || !here.current ? 'no' : ''; last = [] }
    const move = (e: TouchEvent) => {
      if (mode === 'no') return
      const t = e.touches[0], dx = t.clientX - x0, dy = t.clientY - y0
      if (!mode) {
        if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return
        mode = dy > 0 && dy > Math.abs(dx) * 1.2 && e.touches.length === 1 ? 'led' : 'no'
        for (let n = e.target as HTMLElement | null; mode === 'led' && n && n !== b; n = n.parentElement) if (n.matches('input[type=range]') || (n.scrollTop > 0 && /auto|scroll/.test(getComputedStyle(n).overflowY))) mode = 'no'
        if (mode === 'no') return
        y.stop()
        from = y.get()
        y0 = t.clientY
        b.dataset.led = '1'
        if (typing(document.activeElement)) (document.activeElement as HTMLElement).blur()
      }
      e.preventDefault()
      y.set(Math.max(from, from + t.clientY - y0))
      last = [...last.slice(-4), [e.timeStamp, t.clientY]]
    }
    const end = (e: TouchEvent) => {
      if (mode !== 'led') return
      mode = 'no'
      delete b.dataset.led
      const a = last[0], z = last[last.length - 1], speed = a && z[0] > a[0] && e.timeStamp - z[0] < 80 ? (z[1] - a[1]) / (z[0] - a[0]) : 0, way = y.get() - from
      if (e.type === 'touchend' && speed > -0.1 && (way > Math.min(140, b.offsetHeight * 0.3) || (speed > 0.35 && way > 24))) shut.current()
      else animate(y, 0, calm() ? { duration: 0 } : SPRING)
    }
    b.addEventListener('touchstart', start, { passive: true })
    b.addEventListener('touchmove', move, { passive: false })
    b.addEventListener('touchend', end)
    b.addEventListener('touchcancel', end)
    return () => { b.removeEventListener('touchstart', start); b.removeEventListener('touchmove', move); b.removeEventListener('touchend', end); b.removeEventListener('touchcancel', end) }
  }, [wide, y])

  return (
    <motion.div ref={veil} className="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} onClick={onClose}>
      <i className="dim" />
      <motion.div ref={box} tabIndex={-1} role="dialog" aria-modal aria-label={title} className="sheet" style={{ y }} onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0 }} animate={{ y: 0, opacity: 1, transition: SPRING }} exit={wide ? { y: 60, opacity: 0 } : { y: innerHeight, transition: { duration: 0.34, ease: EASE } }}>
        <div className="sheet-h"><h2>{title}</h2><button className="ib" onClick={onClose} aria-label="Закрыть"><IconX size={22} /></button></div>
        <div className="sheet-b" ref={body}>{children}</div>
        {foot && <div className="sheet-f">{foot}</div>}
      </motion.div>
    </motion.div>
  )
}
