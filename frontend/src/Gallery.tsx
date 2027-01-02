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

const TIME = 400, EASING = 'cubic-bezier(.32,.72,0,1)', calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches

/** What lies over the photo on the page (its buttons, the rounded top of the card below) is drawn over the flying photo too: it leaves and comes back softly,
    and the photo lands exactly as the page shows it. The top of the card darkens and lightens together with the page. */
function cover(root: HTMLElement, pic: HTMLElement, over: HTMLElement[], lap: HTMLElement | null, opening: boolean, dark: number) {
  const pr = pic.getBoundingClientRect(), o = { duration: TIME, easing: EASING, fill: 'both' } as const
  const half = opening ? { ...o, duration: TIME * 0.45 } : { ...o, duration: TIME * 0.5, delay: TIME * 0.5 }
  const at = (e: HTMLElement, r: { left: number; top: number; width: number; height: number }) => { Object.assign(e.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, right: 'auto', bottom: 'auto', margin: '0', zIndex: '1', pointerEvents: 'none' }); e.setAttribute('aria-hidden', 'true'); root.append(e) }
  const way = (k: Keyframe[]) => (opening ? k : [...k].reverse())
  for (const e of over) { const c = e.cloneNode(true) as HTMLElement; at(c, e.getBoundingClientRect()); c.animate(way([{ opacity: 1 }, { opacity: 0 }]), half) }
  const r = lap?.getBoundingClientRect()
  if (!r || !lap || r.top >= pr.bottom || r.top < pr.top) return
  const box = document.createElement('div'), top = document.createElement('i'), tone = (v: number) => `rgb(${[255, 255, 255].map((x) => Math.round(x * (1 - v))).join(',')})`
  box.style.overflow = 'hidden'
  Object.assign(top.style, { display: 'block', height: '100%', borderRadius: getComputedStyle(lap).borderRadius })
  box.append(top)
  at(box, { left: r.left, top: r.top, width: r.width, height: pr.bottom - r.top + 4 })
  top.animate(way([{ transform: 'none', opacity: 1 }, { transform: 'translateY(101%)', opacity: 0 }]), opening ? { ...half, duration: TIME * 0.25 } : half)
  top.animate(way([{ backgroundColor: '#fff' }, { backgroundColor: tone(dark) }]), o)
}

/** Full-screen photos: everything follows the finger and settles on springs. Swipe up or down closes, pinch and double tap zoom.
    `over` and `lap` are what covers that picture there; `onLeave` is called when the closing begins.
    `thumb` gives the picture on the page that the photo grows out of and shrinks back into; `onMove` keeps the page on the same photo. */
export function Gallery({ photos, start, onClose, onMove, onLeave, thumb, over, lap }: { photos: string[]; start: number; onClose: (i: number) => void; onMove?: (i: number) => void; thumb?: (i: number) => HTMLElement | null; onLeave?: () => void; over?: () => HTMLElement[]; lap?: () => HTMLElement | null }) {
  const box = useRef<PhotoSwipe | null>(null)
  const cb = useRef({ onClose, onMove, onLeave, thumb, over, lap })
  cb.current = { onClose, onMove, onLeave, thumb, over, lap }
  useOver(true, () => { const p = box.current; if (!p) cb.current.onClose(start); else if (p.opener.isOpen) p.close(); else p.destroy() })
  useEffect(() => {
    let live = true
    const go = () => {
      if (!live || box.current) return
      const p = new PhotoSwipe({
        dataSource: photos.map((src, i) => ({ src, msrc: src, alt: `Фото ${i + 1}` })), index: start,
        paddingFn: (v) => (v.x < 900 ? { top: 0, bottom: 0, left: 0, right: 0 } : { top: 64, bottom: photos.length > 1 ? 104 : 24, left: 84, right: 84 }),
        bgOpacity: 1, spacing: 0.06, loop: false, preload: [1, 3], wheelToZoom: true, returnFocus: false,
        showHideAnimationType: thumb && !calm() ? 'zoom' : 'fade', showAnimationDuration: TIME, hideAnimationDuration: TIME, zoomAnimationDuration: 340, easing: EASING,
        initialZoomLevel: whole, secondaryZoomLevel: (z) => whole(z) * 2.5, maxZoomLevel: (z) => whole(z) * 4.5,
        tapAction: 'toggle-controls', doubleTapAction: 'zoom', bgClickAction: 'close', closeOnVerticalDrag: true, pinchToClose: true,
        closeTitle: 'Закрыть', zoomTitle: 'Приблизить', arrowPrevTitle: 'Предыдущее фото', arrowNextTitle: 'Следующее фото', errorMsg: 'Фото не загрузилось', indexIndicatorSep: ' / ', mainClass: 'gal', zoom: false,
      })
      p.addFilter('itemData', (d) => { const s = sizes.get(d.src!) || [1200, 900]; return { ...d, w: s[0], h: s[1], width: s[0], height: s[1], thumbCropped: true } })
      p.addFilter('thumbEl', (el) => cb.current.thumb?.(p.currIndex) || (el as HTMLElement))
      p.on('contentLoadImage', ({ content }) => { const el = content.element as HTMLImageElement | undefined; if (el) el.referrerPolicy = 'no-referrer' })
      p.on('change', () => cb.current.onMove?.(p.currIndex))
      // the picture on the page is away while it is here, otherwise two of them are seen at once
      let hid: HTMLElement | null = null
      const hide = (on: boolean) => { if (hid) hid.style.visibility = ''; hid = on ? cb.current.thumb?.(p.currIndex) || null : null; if (hid) hid.style.visibility = 'hidden' }
      const fly = (opening: boolean) => {
        const o = p.opener as unknown as { _croppedZoom: boolean; _animateZoom: boolean }, pic = cb.current.thumb?.(p.currIndex)
        if (!o._animateZoom || !o._croppedZoom || !pic || !p.element) { hide(false); return }
        cover(p.element, pic, cb.current.over?.() || [], cb.current.lap?.() || null, opening, opening ? 1 : p.bgOpacity)
        hide(true)
      }
      p.on('openingAnimationStart', () => fly(true))
      p.on('openingAnimationEnd', () => p.element?.querySelectorAll(':scope>[aria-hidden=true][style*=fixed]').forEach((e) => e.remove()))
      p.on('change', () => setTimeout(() => { if (p.opener.isOpen) hide(true) }, 80))
      p.on('closingAnimationStart', () => { cb.current.onLeave?.(); fly(false) })
      p.on('destroy', () => { hide(false); box.current = null; if (live) cb.current.onClose(p.currIndex) })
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
