import { useEffect, useRef } from 'react'

/**
 * Pinch / double-tap zoom for one photo inside a horizontal swipe strip.
 * One finger at 1× → the strip swipes; two fingers → zoom; zoomed → one finger pans.
 * Native touch events with preventDefault (passive: false), so iOS doesn't zoom the whole page.
 */
export function ZoomImg({ src, eager, onZoom }: { src: string; eager?: boolean; onZoom?: (z: boolean) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const img = useRef<HTMLImageElement>(null)
  const zoomCb = useRef(onZoom)
  zoomCb.current = onZoom

  useEffect(() => {
    const el = box.current!, im = img.current!
    let s = 1, x = 0, y = 0
    let start: { d: number; s: number; mx: number; my: number; x: number; y: number } | null = null
    let pan: { px: number; py: number; x: number; y: number } | null = null
    let lastTap = 0
    const clamp = () => {
      const r = el.getBoundingClientRect()
      const mx = (r.width * (s - 1)) / 2, my = (r.height * (s - 1)) / 2
      x = Math.min(mx, Math.max(-mx, x)); y = Math.min(my, Math.max(-my, y))
    }
    const apply = (anim = false) => {
      im.style.transition = anim ? 'transform .32s cubic-bezier(.32,.72,0,1)' : 'none'
      im.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${s})`
      el.classList.toggle('zoomed', s > 1.01)
      zoomCb.current?.(s > 1.01)
    }
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
    const mid = (t: TouchList) => {
      const r = el.getBoundingClientRect()
      return [(t[0].clientX + t[1].clientX) / 2 - r.left - r.width / 2, (t[0].clientY + t[1].clientY) / 2 - r.top - r.height / 2]
    }
    const ts = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault()
        const [mx, my] = mid(e.touches)
        start = { d: dist(e.touches), s, mx, my, x, y }
        pan = null
      } else if (e.touches.length === 1) {
        const now = Date.now()
        if (now - lastTap < 280) {
          // double tap: zoom to 2.5× at the finger, or back to 1×
          e.preventDefault()
          const r = el.getBoundingClientRect()
          const px = e.touches[0].clientX - r.left - r.width / 2, py = e.touches[0].clientY - r.top - r.height / 2
          if (s > 1.01) { s = 1; x = 0; y = 0 } else { s = 2.5; x = -px * 1.5; y = -py * 1.5; clamp() }
          apply(true)
          lastTap = 0
          return
        }
        lastTap = now
        if (s > 1.01) pan = { px: e.touches[0].clientX, py: e.touches[0].clientY, x, y }
      }
    }
    const tm = (e: TouchEvent) => {
      if (e.touches.length === 2 && start) {
        e.preventDefault()
        const ns = Math.min(5, Math.max(0.9, start.s * (dist(e.touches) / start.d)))
        const [mx, my] = mid(e.touches)
        // keep the point between the fingers under the fingers
        x = mx - ((start.mx - start.x) * ns) / start.s
        y = my - ((start.my - start.y) * ns) / start.s
        s = ns
        apply()
      } else if (e.touches.length === 1 && pan && s > 1.01) {
        e.preventDefault()
        x = pan.x + (e.touches[0].clientX - pan.px)
        y = pan.y + (e.touches[0].clientY - pan.py)
        clamp()
        apply()
      }
    }
    const te = (e: TouchEvent) => {
      if (e.touches.length < 2) start = null
      if (e.touches.length === 0) {
        pan = null
        if (s < 1.05) { s = 1; x = 0; y = 0 } else clamp()
        apply(true)
      }
    }
    // desktop: wheel / dblclick
    const dbl = (e: MouseEvent) => {
      const r = el.getBoundingClientRect()
      if (s > 1.01) { s = 1; x = 0; y = 0 } else { s = 2.5; x = -(e.clientX - r.left - r.width / 2) * 1.5; y = -(e.clientY - r.top - r.height / 2) * 1.5; clamp() }
      apply(true)
    }
    el.addEventListener('touchstart', ts, { passive: false })
    el.addEventListener('touchmove', tm, { passive: false })
    el.addEventListener('touchend', te)
    el.addEventListener('touchcancel', te)
    el.addEventListener('dblclick', dbl)
    return () => {
      el.removeEventListener('touchstart', ts); el.removeEventListener('touchmove', tm)
      el.removeEventListener('touchend', te); el.removeEventListener('touchcancel', te); el.removeEventListener('dblclick', dbl)
    }
  }, [])

  return (
    <div className="zimg" ref={box}>
      <img ref={img} src={src} alt="" referrerPolicy="no-referrer" decoding="async" loading={eager ? 'eager' : 'lazy'} draggable={false} />
    </div>
  )
}
