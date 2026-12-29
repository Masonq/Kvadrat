import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigationType, useLocation } from 'react-router-dom'
import type { Card } from './api'
import { FlatCard, FlatSkeleton } from './ui'

interface Page { items: Card[]; total: number; pages: number }
interface Saved { items: Card[]; page: number; pages: number; total: number; at: number }
// loaded pages live while the tab lives, so «back» from a flat returns to the same place
const kept = new Map<string, Saved>()
const FRESH = 10 * 60000

/** Endless list: loads the next page before the end is reached; a failed page waits for a tap instead of hammering the server. */
export function useEndless(key: string, get: (page: number, signal: AbortSignal) => Promise<Page>, reuse = true, tap = false) {
  const pick = () => { const k = reuse ? kept.get(key) : null; return k && Date.now() - k.at < FRESH ? k : null }
  const [s, setS] = useState<Saved | null>(pick)
  const [err, setErr] = useState(false)
  const [n, setN] = useState(0)
  const [wait, setWait] = useState(false)
  const busy = useRef<AbortController | null>(null)
  const fn = useRef(get)
  fn.current = get
  const shown = useRef(key)

  const load = useCallback((from: Saved | null) => {
    busy.current?.abort()
    const ac = new AbortController()
    busy.current = ac
    setErr(false); setWait(true)
    fn.current((from?.page || 0) + 1, ac.signal).then((r) => {
      if (ac.signal.aborted) return
      const have = new Set(from?.items.map((x) => x.id))
      const next = { items: [...(from?.items || []), ...r.items.filter((x) => !have.has(x.id))], page: (from?.page || 0) + 1, pages: r.pages, total: r.total, at: Date.now() }
      kept.set(key, next); if (kept.size > 12) kept.delete(kept.keys().next().value!)
      busy.current = null; setS(next); setWait(false)
    }).catch((e) => { if (e.name !== 'AbortError' && !ac.signal.aborted) { busy.current = null; setErr(true); setWait(false) } })
  }, [key])
  useEffect(() => {
    let start = s
    if (shown.current !== key) { shown.current = key; start = pick(); setS(start) }
    if (!start) load(null)
    return () => { busy.current?.abort(); busy.current = null }
  }, [key, n]) // eslint-disable-line react-hooks/exhaustive-deps

  const end = useRef<HTMLDivElement>(null)
  const more = !!s && s.page < s.pages
  useEffect(() => {
    if (tap || !end.current || !more || err) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !busy.current) load(s) }, { rootMargin: '1200px' })
    io.observe(end.current)
    return () => io.disconnect()
  }, [s, more, err, load])
  const same = shown.current === key
  return { items: same ? s?.items : undefined, total: s?.total || 0, err, more, end, busy: wait, retry: () => (s ? load(s) : (kept.delete(key), setN(n + 1))) }
}

export function EndlessGrid({ f, on, onOver, cls = 'gs' }: { f: ReturnType<typeof useEndless>; on?: number | null; onOver?: (c: Card | null) => void; cls?: string }) {
  return <>
    <div className={cls}>{f.items ? f.items.map((c) => <FlatCard key={c.id} c={c} on={on === c.id} onOver={onOver} />) : Array.from({ length: 8 }, (_, i) => <FlatSkeleton key={i} />)}{f.items && f.more && !f.err && [0, 1, 2, 3].map((i) => <FlatSkeleton key={'m' + i} />)}</div>
    <div ref={f.end} />
    {f.items && f.err && <div className="feed-end"><p>Не удалось загрузить дальше</p><button className="btn sec" onClick={f.retry}>Попробовать снова</button></div>}
    {f.items && f.items.length > 8 && !f.more && <p className="feed-end">Вы посмотрели всё. Новые квартиры появляются каждый день</p>}
  </>
}

/** Browsers restore the scroll before our lists are drawn, so we do it ourselves. */
const where = new Map<string, number>()
export function useScrollMemory() {
  const l = useLocation()
  const type = useNavigationType()
  const cur = useRef(l.key)
  const path = useRef('')
  useEffect(() => {
    history.scrollRestoration = 'manual'
    const f = () => where.set(cur.current, scrollY)
    addEventListener('scroll', f, { passive: true })
    return () => removeEventListener('scroll', f)
  }, [])
  useLayoutEffect(() => {
    const y = type === 'POP' ? where.get(l.key) || 0 : 0
    cur.current = l.key
    if (path.current === l.pathname) return
    path.current = l.pathname
    if (l.hash) return
    window.scrollTo(0, y)
    if (!y) return
    // lazy pages and pictures may still be growing: try for a second, stop as soon as the person scrolls himself
    let live = true
    const until = Date.now() + 1000
    const stop = () => { live = false }
    const step = () => { if (!live) return; if (Math.abs(scrollY - y) > 2) window.scrollTo(0, y); if (Date.now() < until) requestAnimationFrame(step) }
    requestAnimationFrame(step)
    addEventListener('touchstart', stop, { once: true, passive: true }); addEventListener('wheel', stop, { once: true, passive: true })
    return () => { live = false; removeEventListener('touchstart', stop); removeEventListener('wheel', stop) }
  }, [l.key]) // eslint-disable-line react-hooks/exhaustive-deps
}
