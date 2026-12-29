import gsap from 'gsap'
import { KMap, type KBuilding } from './kmap'
import { MAP } from './geo'
import { lang } from './i18n'


interface Way { wide: boolean; calm: boolean; to: { x: number; y: number } | null; house: boolean; rooms: number }

/** The first screen: a night map; with the scroll the camera goes down to a district, a street, a house and into the flat.
    The page shows its texts and cards by itself, here is only the movement, so nothing is lost when this file does not load. */
export function fly(track: HTMLElement, { wide, calm, to, house, rooms }: Way) {
  const S = track.firstElementChild as HTMLElement
  const q = (s: string) => S.querySelector(s) as HTMLElement | null, qa = (s: string) => [...S.querySelectorAll<HTMLElement>(s)]
  const host = q('.sky')!, pinBox = q('.kov')!, h0 = q('.h0')!, w0 = S.clientWidth
  const z0 = wide ? Math.min(0.34, Math.max(0.2, w0 / 6200)) : Math.min(0.24, Math.max(0.15, w0 / 2200))
  const from = wide ? { x: -w0 * 0.14 / z0, y: 60 } : { x: 330, y: 300 }
  const B = to ? { ...to } : { ...from }, cam = { t: 0, z: z0, dx: 0, dy: 0 }
  let mark: KBuilding | null = null, p = 0, goal = 0, raf = 0, dead = false
  const T = gsap.timeline({ paused: true, defaults: { ease: 'none' }, onUpdate: () => look() })

  const pins = () => {
    const [W, H] = km.size, z = km.view.z, a = Math.max(0, Math.min(1, wide ? 1 - (z - 0.5) / 0.4 : 1 - (z - 0.4) / 0.3))
    pinBox.style.opacity = String(a); pinBox.style.display = a ? 'block' : 'none'
    if (!a) return
    const o = host.getBoundingClientRect(), used: number[][] = []
    const R = p > 0.002 ? [] : qa(wide ? '.fcd,.mw>span,.h0 p' : '.fcd,.h0,.dock').filter((e) => e.offsetWidth).map((e) => { const b = e.getBoundingClientRect(); return [b.left - o.left - 40, b.top - o.top - 22, b.right - o.left + 40, b.bottom - o.top + 22] })
    for (const el of pinBox.children as unknown as HTMLElement[]) {
      const [x, y] = km.project(+el.dataset.x!, +el.dataset.y!)
      const out = (wide ? x < W * 0.5 || x > W - 40 || y < 90 || y > H - 170 : x < 34 || x > W - 34 || y < 80 || y > H - 90)
        || R.some((r) => x > r[0] && x < r[2] && y > r[1] && y < r[3]) || used.some((u) => Math.abs(u[0] - x) < 74 && Math.abs(u[1] - y) < 38)
      if (!out) used.push([x, y])
      el.style.visibility = out ? 'hidden' : 'visible'; el.style.transform = `translate(${x}px,${y}px)`
    }
  }
  // the point of the house glides to the middle of the screen while the scale grows
  const look = () => {
    if (dead) return
    const e = Math.min(1, cam.t * 1.5), s = (1 - e) * (1 - e), dx = (B.x - from.x) * z0 * s, dy = (B.y - from.y) * z0 * s
    km.set({ x: B.x - dx / cam.z + cam.dx, y: B.y - dy / cam.z + cam.dy, z: cam.z })
  }
  const km = KMap(host, {
    data: MAP, x: from.x, y: from.y, z: z0, dark: true, still: true, quiet: !wide, dpr: 2, max: 12, lat: lang !== 'ru',
    mask: wide ? undefined : (_, y) => p < 0.1 && y < h0.offsetTop + h0.offsetHeight + 14, onMove: () => !dead && pins(),
    onReady: () => { if (house) { const m = km.mark(B.x, B.y); if (m && Math.hypot(m.x - B.x, m.y - B.y) < 60) { B.x = m.x; B.y = m.y; mark = m } else if (m) km.mark(1e7, 1e7) } look() },
  })
  const stop = () => { dead = true; cancelAnimationFrame(raf); T.kill(); intro?.kill(); gsap.killTweensOf(cam); io.disconnect(); km.destroy() }
  // nothing is drawn while the screen is out of sight
  const io = new IntersectionObserver(([e]) => km.sleep(!e.isIntersecting)); io.observe(S)
  let intro: gsap.core.Tween | null = null
  if (calm || !to) return stop
  if (scrollY < 40) intro = gsap.fromTo(cam, { z: z0 * 0.72 }, { z: z0, duration: 1.8, ease: 'power3.out', onUpdate: () => { if (!p) look() } })

  const end = house ? 0.5 : 0.9, z1 = house ? (wide ? 6.4 : 4.4) : 0.95      // without a flat the flight ends over the district
  T.to(cam, { t: 1, duration: end, ease: 'power1.inOut' }, 0).to(cam, { z: z1, duration: end, ease: (n: number) => (Math.pow(z1 / z0, n) - 1) / (z1 / z0 - 1) }, 0)
  const k = house ? 1 : 2.2      // the short flight has fewer screens: the same parting takes a larger part of it
  T.fromTo(h0, { y: 0, autoAlpha: 1 }, { y: -160, autoAlpha: 0, duration: 0.1 * k, ease: 'power1.in', immediateRender: false }, 0.01)
    .fromTo(q('.dock'), { autoAlpha: 1, yPercent: 0 }, { autoAlpha: 0, yPercent: 50, duration: 0.07 * k, immediateRender: false }, 0.01).fromTo(q('.veil'), { opacity: 1 }, { opacity: 0.35, duration: 0.15 * k, immediateRender: false }, 0.02)
  const go = wide ? [[260, -420], [520, -160], [300, 420]] : [[240, -300], [-240, 60]]
  qa('.fcd').forEach((el, i) => T.to(el, { x: go[i][0], y: go[i][1], scale: 1.5, autoAlpha: 0, duration: 0.13 * k, ease: 'power1.in' }, 0.01))
  const word = (n: string, a: number, b: number) => {
    const el = q(`[data-s=${n}]`)
    if (!el) return
    T.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.01 }, a).fromTo(el.querySelectorAll('.mw>span'), { yPercent: 115 }, { yPercent: 0, duration: 0.045 * k, ease: 'power3.out' }, a)
    if (b) T.to(el, { autoAlpha: 0, y: -60, duration: 0.03, ease: 'power2.in' }, b)
  }
  if (house) { const two = !q('[data-s=b]'); word('a', 0.12, two ? 0.27 : 0.22); word('b', 0.255, 0.355); word('c', two ? 0.33 : 0.39, 0.485) } else word('a', 0.42, 0)
  const room = (n: number, a: number, len: number) => {
    const r = q(`[data-r="${n}"]`)!, t = q(`[data-t="${n}"]`)!
    T.set(r, { visibility: 'visible' }, a).fromTo(r.querySelector('img'), { scale: 1.28 }, { scale: 1, duration: len + 0.06, ease: 'power2.out' }, a)
    T.fromTo(t, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.02 }, a + 0.07).fromTo(t.querySelectorAll('.mw>span'), { yPercent: 115 }, { yPercent: 0, duration: 0.05, ease: 'power3.out' }, a + 0.07)
      .fromTo(t.querySelectorAll('.fx>*'), { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.05, stagger: 0.008, ease: 'power2.out' }, a + 0.085)
    if (n < rooms) T.to(t, { autoAlpha: 0, y: -50, duration: 0.025 }, a + len - 0.01)
    return r
  }
  if (house && rooms) {
    // the outline of the house opens to the whole screen
    const r1 = room(1, 0.5, 0.19), door = { k: 0 }
    T.fromTo(door, { k: 0 }, { k: 1, duration: 0.09, ease: 'power2.inOut', onUpdate: () => {
      const W = S.clientWidth, H = S.clientHeight, bw = mark ? (mark.w * cam.z) / 4 : 60, bh = mark ? (mark.h * cam.z) / 4 : 80, o = 1 - door.k
      r1.style.clipPath = door.k > 0.999 ? 'none' : `inset(${(H / 2 - bh) * o}px ${(W / 2 - bw) * o}px round ${26 * o}px)`
    } }, 0.5)
    T.fromTo(room(2, 0.69, 0.155), { clipPath: 'inset(0% 0% 0% 100%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.07, ease: 'power2.inOut' }, 0.69)
    T.fromTo(room(3, 0.845, 0.155), { clipPath: 'inset(100% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.07, ease: 'power2.inOut' }, 0.845)
  }
  T.to({}, { duration: 0.001 }, 0.999)

  const bar = q('.prg i')!
  const run = () => {
    raf = 0
    if (dead) return
    const d = goal - p
    p = Math.abs(d) < 0.0004 ? goal : p + d * 0.14
    T.progress(p)
    bar.style.transform = wide ? `scaleY(${p})` : `scaleX(${p})`
    if (p !== goal) raf = requestAnimationFrame(run)
  }
  const onS = () => {
    const r = track.getBoundingClientRect()
    goal = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - S.clientHeight)))
    if (goal && intro) { intro.kill(); intro = null; cam.z = z0 }
    if (!raf && goal !== p) raf = requestAnimationFrame(run)
  }
  const onM = (e: PointerEvent) => {
    if (p > 0.1 || e.pointerType !== 'mouse') return
    const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5
    qa('.fcd img').forEach((el) => gsap.to(el, { x: x * -10, y: y * -8, scale: 1.08, duration: 0.9, overwrite: 'auto' }))
    gsap.to(cam, { dx: (x * 15) / cam.z, dy: (-y * 15) / cam.z, duration: 1.2, overwrite: 'auto', onUpdate: () => { if (p < 0.02) look() } })
  }
  addEventListener('scroll', onS, { passive: true }); addEventListener('resize', onS)
  if (wide) S.addEventListener('pointermove', onM)
  onS()
  return () => { removeEventListener('scroll', onS); removeEventListener('resize', onS); S.removeEventListener('pointermove', onM); stop(); gsap.set(qa('.fcd,.fcd img,.h0,.dock,.veil,.stp,.rm,.rmt,.mw>span,.fx>*,.rm img'), { clearProps: 'all' }) }
}
