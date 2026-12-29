import { useEffect, useRef } from 'react'
import PhotoSwipe from 'photoswipe'
import 'photoswipe/style.css'
import { useOver } from './back'

// real sizes of the pictures: without them a zoom starts from a wrong place and jumps
const sizes = new Map<string, [number, number]>()
const measure = (src: string) => new Promise<void>((ok) => {
  if (sizes.has(src)) return ok()
  const im = new Image()
  im.referrerPolicy = 'no-referrer'
  im.onload = () => { sizes.set(src, [im.naturalWidth, im.naturalHeight]); ok() }
  im.onerror = () => ok()
  im.src = src
})

// the whole photo on the screen; small ones are enlarged too, at most twice
const whole = (z: { fit: number; panAreaSize: { x: number; y: number } | null; elementSize: { x: number; y: number } | null }) => (z.panAreaSize && z.elementSize ? Math.min(z.panAreaSize.x / z.elementSize.x, z.panAreaSize.y / z.elementSize.y, 2) : z.fit)

/** Full-screen photos: everything follows the finger and settles on springs. Swipe up or down closes, pinch and double tap zoom.
    `thumb` gives the picture on the page that the photo grows out of and shrinks back into; `onMove` keeps the page on the same photo. */
export function Gallery({ photos, start, onClose, onMove, thumb }: { photos: string[]; start: number; onClose: (i: number) => void; onMove?: (i: number) => void; thumb?: (i: number) => HTMLElement | null }) {
  const box = useRef<PhotoSwipe | null>(null)
  const cb = useRef({ onClose, onMove, thumb })
  cb.current = { onClose, onMove, thumb }
  useOver(true, () => { const p = box.current; if (!p) cb.current.onClose(start); else if (p.opener.isOpen) p.close(); else p.destroy() })
  useEffect(() => {
    let live = true
    const go = () => {
      if (!live || box.current) return
      const p = new PhotoSwipe({
        dataSource: photos.map((src, i) => ({ src, msrc: src, alt: `Фото ${i + 1}` })), index: start,
        paddingFn: (v) => (v.x < 900 ? { top: 0, bottom: 0, left: 0, right: 0 } : { top: 64, bottom: photos.length > 1 ? 104 : 24, left: 84, right: 84 }),
        bgOpacity: 1, spacing: 0.06, loop: false, preload: [1, 3], wheelToZoom: true, returnFocus: false,
        showHideAnimationType: thumb ? 'zoom' : 'fade', showAnimationDuration: 300, hideAnimationDuration: 280, zoomAnimationDuration: 320, easing: 'cubic-bezier(.22,.8,.24,1)',
        initialZoomLevel: whole, secondaryZoomLevel: (z) => whole(z) * 2.5, maxZoomLevel: (z) => whole(z) * 4.5,
        tapAction: 'toggle-controls', doubleTapAction: 'zoom', bgClickAction: 'close', closeOnVerticalDrag: true, pinchToClose: true,
        closeTitle: 'Закрыть', zoomTitle: 'Приблизить', arrowPrevTitle: 'Предыдущее фото', arrowNextTitle: 'Следующее фото', errorMsg: 'Фото не загрузилось', indexIndicatorSep: ' / ', mainClass: 'gal', zoom: false,
      })
      p.addFilter('itemData', (d) => { const s = sizes.get(d.src!) || [1200, 900]; return { ...d, w: s[0], h: s[1], width: s[0], height: s[1], thumbCropped: true } })
      p.addFilter('thumbEl', (el) => cb.current.thumb?.(p.currIndex) || (el as HTMLElement))
      p.on('contentLoadImage', ({ content }) => { const el = content.element as HTMLImageElement | undefined; if (el) el.referrerPolicy = 'no-referrer' })
      p.on('change', () => cb.current.onMove?.(p.currIndex))
      p.on('destroy', () => { box.current = null; if (live) cb.current.onClose(p.currIndex) })
      // desktop: small photos in a row under the big one
      if (innerWidth >= 900 && photos.length > 1) p.on('uiRegister', () => p.ui!.registerElement({ name: 'strip', order: 20, isButton: false, appendTo: 'root', onInit: (el) => {
        const all = photos.map((src, i) => { const b = document.createElement('button'), im = document.createElement('img'); b.type = 'button'; b.setAttribute('aria-label', `Фото ${i + 1}`); im.referrerPolicy = 'no-referrer'; im.loading = 'lazy'; im.alt = ''; im.src = src; b.append(im); b.onclick = () => p.goTo(i); el.append(b); return b })
        const mark = () => all.forEach((b, i) => { b.classList.toggle('on', i === p.currIndex); if (i === p.currIndex) b.scrollIntoView({ block: 'nearest', inline: 'center' }) })
        mark(); p.on('change', mark)
      } }))
      box.current = p
      p.init()
      // a photo that arrives later gets its true shape
      photos.forEach((src, i) => { if (!sizes.has(src) && Math.abs(i - start) < 4) measure(src).then(() => { if (live && box.current === p) p.refreshSlideContent(i) }) })
      p.on('change', () => [1, -1, 2, 3].forEach((n) => { const i = p.currIndex + n, s = photos[i]; if (s && !sizes.has(s)) measure(s).then(() => { if (live && box.current === p) p.refreshSlideContent(i) }) }))
    }
    const t = setTimeout(go, 1200)      // a slow connection still opens the viewer
    measure(photos[start]).then(go)
    return () => { live = false; clearTimeout(t); box.current?.destroy(); box.current = null }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}
