/* Scroll & motion toolkit: Lenis smooth scroll + GSAP ScrollTrigger + small helpers. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import { isTg } from './tg'

gsap.registerPlugin(ScrollTrigger)
// iOS/Android show and hide the address bar while scrolling; that resize must not re-layout every trigger
ScrollTrigger.config({ ignoreMobileResize: true })
export { gsap, ScrollTrigger }

let lenis: Lenis | null = null
export const getLenis = () => lenis
export const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function useSmoothScroll() {
  useEffect(() => {
    // smooth wheel scrolling is a desktop nicety; on touch screens Lenis only gets in the way (a stopped Lenis
    // swallows touch moves, which froze the photo viewer on iPhone)
    if (reduced() || isTg() || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    lenis = new Lenis({ duration: 1.15, easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), smoothWheel: true })
    lenis.on('scroll', ScrollTrigger.update)
    const tick = (time: number) => lenis?.raf(time * 1000)
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)
    return () => { gsap.ticker.remove(tick); lenis?.destroy(); lenis = null }
  }, [])
}

export function scrollTop(immediate = true) {
  if (lenis) lenis.scrollTo(0, { immediate })
  else window.scrollTo({ top: 0, behavior: immediate ? 'auto' : 'smooth' })
}

export function lockScroll(on: boolean) {
  if (lenis) on ? lenis.stop() : lenis.start()
  // only lock when the document itself scrolls; toggling overflow on immersive pages forces a relayout (visible jump on iOS)
  if (!on || document.documentElement.scrollHeight > window.innerHeight + 1) document.documentElement.style.overflow = on ? 'hidden' : ''
}

/** Fade/slide-up every [data-reveal] child of the root when it enters the viewport (batched, staggered). */
export function useReveal(root: React.RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useLayoutEffect(() => {
    if (!root.current || reduced()) return
    const ctx = gsap.context(() => {
      const els = gsap.utils.toArray<HTMLElement>('[data-reveal]:not([data-revealed])')
      gsap.set(els, { y: 40, opacity: 0 })
      ScrollTrigger.batch(els, {
        start: 'top 92%',
        once: true,
        onEnter: (batch) => {
          batch.forEach((b) => b.setAttribute('data-revealed', ''))
          gsap.to(batch, { y: 0, opacity: 1, duration: 1, ease: 'expo.out', stagger: 0.08, overwrite: true })
        },
      })
    }, root)
    requestAnimationFrame(() => ScrollTrigger.refresh())
    return () => ctx.revert()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

/** Heading whose words slide up from a mask when scrolled into view. */
export function SplitWords({ text, as = 'h2', className, delay = 0, immediate = false }:
  { text: string; as?: 'h1' | 'h2' | 'h3' | 'p'; className?: string; delay?: number; immediate?: boolean }) {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || reduced()) return
    const words = el.querySelectorAll('.w > span')
    const ctx = gsap.context(() => {
      gsap.set(words, { yPercent: 110, rotate: 4 })
      gsap.to(words, {
        yPercent: 0, rotate: 0, duration: 1.1, ease: 'expo.out', stagger: 0.06, delay,
        scrollTrigger: immediate ? undefined : { trigger: el, start: 'top 88%', once: true },
      })
    }, el)
    return () => ctx.revert()
  }, [text, delay, immediate])
  const Tag = as as any
  return (
    <Tag ref={ref} className={`reveal-words ${className || ''}`} aria-label={text}>
      {text.split(' ').map((w, i) => (
        <span key={i} aria-hidden><span className="w"><span>{w}</span></span>{' '}</span>
      ))}
    </Tag>
  )
}

/** Count up to a number when visible. */
export function Counter({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLElement>(null)
  const [shown, setShown] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (reduced()) { setShown(value); return }
    const obj = { v: 0 }
    const st = ScrollTrigger.create({
      trigger: el, start: 'top 90%', once: true,
      onEnter: () => gsap.to(obj, { v: value, duration: 2, ease: 'expo.out', onUpdate: () => setShown(Math.round(obj.v)) }),
    })
    return () => st.kill()
  }, [value])
  return <b ref={ref} className={className}>{shown.toLocaleString('de-DE')}</b>
}

/** Element that is gently pulled toward the cursor (desktop only). */
export function Magnetic({ children, strength = 0.3 }: { children: ReactNode; strength?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || window.matchMedia('(hover: none)').matches || reduced()) return
    const xTo = gsap.quickTo(el, 'x', { duration: 0.6, ease: 'elastic.out(1, 0.4)' })
    const yTo = gsap.quickTo(el, 'y', { duration: 0.6, ease: 'elastic.out(1, 0.4)' })
    const move = (e: MouseEvent) => {
      const r = el.getBoundingClientRect()
      xTo((e.clientX - (r.left + r.width / 2)) * strength)
      yTo((e.clientY - (r.top + r.height / 2)) * strength)
    }
    const leave = () => { xTo(0); yTo(0) }
    el.addEventListener('mousemove', move)
    el.addEventListener('mouseleave', leave)
    return () => { el.removeEventListener('mousemove', move); el.removeEventListener('mouseleave', leave) }
  }, [strength])
  return <span ref={ref} style={{ display: 'inline-flex' }}>{children}</span>
}

/** Soft violet light following the cursor. */
export function CursorGlow() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || window.matchMedia('(hover: none)').matches) return
    const x = gsap.quickTo(el, 'left', { duration: 0.8, ease: 'power3' })
    const y = gsap.quickTo(el, 'top', { duration: 0.8, ease: 'power3' })
    const m = (e: MouseEvent) => { x(e.clientX); y(e.clientY) }
    window.addEventListener('mousemove', m)
    return () => window.removeEventListener('mousemove', m)
  }, [])
  return <div ref={ref} className="cursor-glow" />
}
