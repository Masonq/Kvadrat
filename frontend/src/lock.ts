import { useEffect } from 'react'

/* ---- the page under an open window stays where it is ----
   iPhone Safari scrolls the page with a finger even when it is told not to (overflow: hidden), and its toolbar then shrinks and grows,
   so the window jumps. Here a finger moves only what can move inside the window. */
let open = 0, x0 = 0, y0 = 0, slide = false      // slide: this finger leads a slider
const start = (e: TouchEvent) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; slide = false }
function move(e: TouchEvent) {
  if (slide || !e.cancelable) return      // the scrolling inside the window is already going on
  const dx = x0 - e.touches[0].clientX, dy = y0 - e.touches[0].clientY, flat = Math.abs(dx) > Math.abs(dy)
  if (e.touches.length === 1) for (let n = e.target as HTMLElement | null; n && n !== document.body; n = n.parentElement) {
    if (n.matches('input[type=range]') && Math.abs(dy) <= Math.abs(dx)) { slide = true; return }
    const room = flat ? n.scrollWidth - n.clientWidth : n.scrollHeight - n.clientHeight
    if (room < 2 || !/auto|scroll/.test(getComputedStyle(n)[flat ? 'overflowX' : 'overflowY'])) continue
    const at = flat ? n.scrollLeft : n.scrollTop, d = flat ? dx : dy
    if (d < 0 ? at > 0 : at < room - 1) return
  }
  e.preventDefault()
}
export function useLock(on: boolean) {
  useEffect(() => {
    if (!on) return
    if (!open++) {
      document.body.classList.add('lock')
      document.addEventListener('touchstart', start, { passive: true })
      document.addEventListener('touchmove', move, { passive: false })
    }
    return () => {
      if (--open) return
      document.body.classList.remove('lock')
      document.removeEventListener('touchstart', start)
      document.removeEventListener('touchmove', move)
    }
  }, [on])
}
