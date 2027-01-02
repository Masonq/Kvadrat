import { useCallback, useEffect, useRef } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'

/* ---- «back» arrows: always to the page the person really came from, never in a circle ---- */
const read = (): (string | null)[] => { try { return JSON.parse(sessionStorage.kvart_trail || '[]') } catch { return [] } }
let trail = read()
const at = () => Number(history.state?.idx) || 0
const path = (u: string) => u.split('?')[0]

/** Remembers the addresses of this tab in order; lives in App. */
export function useTrail() {
  const l = useLocation(), type = useNavigationType()
  useEffect(() => {
    const i = at()
    if (type === 'PUSH') trail.length = Math.min(trail.length, i)
    while (trail.length < i) trail.push(null)
    trail[i] = l.pathname + l.search
    try { sessionStorage.kvart_trail = JSON.stringify(trail) } catch { /* private mode */ }
  }, [l.key, l.pathname, l.search]) // eslint-disable-line react-hooks/exhaustive-deps
}
/* ---- how a new page appears ----
   Forward: softly and a little from below. Back by our own button: only softly. Back by the browser (a finger from the edge of the screen):
   the phone has already drawn the movement itself, a second one on top of it is a blink. */
let ours = 0, shown: [string, string] = ['', '']
export function enter(key: string, type: string) {
  if (shown[0] !== key) { shown = [key, !shown[0] ? '' : type !== 'POP' ? 'fwd' : Date.now() - ours < 1000 ? 'bwd' : '']; ours = 0 }
  return shown[1]
}
/** How far back the last different page is; 0 when this page was opened by a link and there is nothing behind it. */
function behind() {
  const i = at(), here = location.pathname
  for (let k = i - 1; k >= 0; k--) if (trail[k] == null || path(trail[k]!) !== here) return i - k
  return 0
}
/** The address one step behind, even on the same page. */
export const before = () => trail[at() - 1] || ''
const after = (fn: () => void) => addEventListener('popstate', () => setTimeout(fn), { once: true })

export function useBack() {
  const go0 = useNavigate()
  const nav = useCallback(((to: never, o: never) => { ours = Date.now(); return go0(to, o) }) as typeof go0, [go0])
  // nothing but this page (or its own steps) in the history: its first entry becomes the new page
  const first = useCallback((to: string) => { const i = at(), go = () => nav(to, { replace: true }); if (i) { after(go); nav(-i) } else go() }, [nav])
  /** To the previous page, or to the parent section when there is none. */
  /** Finishes a form: the steps of the form leave the history, so «back» does not reopen it. */
  const finish = useCallback((to: string) => {
    const n = behind(), prev = n ? trail[at() - n] : null
    if (!n) { first(to); return }
    after(() => { if (!prev || path(prev) !== path(to)) nav(to); else if (prev !== to) nav(to, { replace: true }) })
    nav(-n)
  }, [nav, first])
  /** Returns to a page that is right behind this one instead of stacking a second copy of it. */
  const swap = useCallback((to: string) => {
    const n = behind(), prev = n ? trail[at() - n] : null
    if (!prev || path(prev) !== path(to)) { nav(to); return }
    if (prev !== to) after(() => nav(to, { replace: true }))
    nav(-n)
  }, [nav])
  /** To the previous page, or to the parent section when there is none. A parent with «?» also hands its filters over. */
  const back = useCallback((parent = '/') => {
    const n = behind(), prev = n ? trail[at() - n] : null
    if (!n) first(parent)
    else if (prev && parent.includes('?') && path(prev) === path(parent)) swap(parent)
    else nav(-n)
  }, [nav, swap, first])
  return { back, finish, swap }
}

/* ---- windows over a page (sheets, photos, the big map): the phone's «back» closes them first ---- */
const wins: { close: () => void }[] = []
let timer = 0, going = false      // going: a step back is already on its way
const depth = () => Number(history.state?.over) || 0
const settle = () => {
  if (going || depth() <= wins.length) return
  going = true
  history.go(wins.length - depth())
}
if (typeof window !== 'undefined') addEventListener('popstate', () => {
  going = false
  while (wins.length > depth()) wins.pop()!.close()
  settle()      // a leftover of a window that is already gone: step over it
})
export function useOver(open: boolean, close: () => void) {
  const fn = useRef(close)
  fn.current = close
  useEffect(() => {
    if (!open) return
    const me = { close: () => fn.current() }
    clearTimeout(timer)
    wins.push(me)
    if (depth() < wins.length) history.pushState({ ...history.state, over: wins.length }, '')
    return () => {
      const i = wins.indexOf(me)
      if (i >= 0) wins.splice(i, 1)
      clearTimeout(timer); timer = window.setTimeout(settle)
    }
  }, [open])
}
/** Does something that changes the address after the open window has left the history. */
export function leave(fn: () => void) {
  if (!depth()) { fn(); return }
  after(fn)
  going = true
  history.go(-depth())
}
