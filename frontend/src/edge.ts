import { useEffect, useLayoutEffect, useState } from 'react'
import { api } from './api'

/* ---- a page that begins with a photo goes on above it in the colour of the photo ----
   It is seen when the page is pulled down, and Safari paints the strip with the clock with it. The page's own background does it;
   further down it is white again, so nothing coloured shows under the end of the page. */
const known = new Map<string, string>()
const paint = (c: string) => {
  document.documentElement.style.backgroundColor = c
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', c || '#FFFFFF')
}
/** What the server already told. */
export const learn = (e?: Record<string, string>) => { for (const u in e) if (!known.get(u)) known.set(u, e[u]) }
/** The colour over a photo, for the place where it is still loading. */
export const edgeOf = (u?: string) => (u && known.get(u)) || undefined
export function useEdge(id: number, photos: string[], i: number, dark: boolean) {
  const [, redraw] = useState(0)
  useEffect(() => {
    let live = true
    for (const n of [i, i + 1]) {
      const u = photos[n]
      if (!u || known.has(u)) continue
      known.set(u, '')
      api<{ color: string | null }>(`/api/listings/${id}/edge?n=${n}`).then((r) => { if (r.color) known.set(u, r.color); if (live) redraw((x) => x + 1) }).catch(() => known.delete(u))
    }
    return () => { live = false }
  }, [id, i]) // eslint-disable-line react-hooks/exhaustive-deps
  const c = dark ? '#000000' : known.get(photos[i]) || ''
  useLayoutEffect(() => {
    let was: string | null = null
    const f = () => { const now = dark || scrollY < 240 ? c : ''; if (now !== was) paint(was = now) }
    f()
    addEventListener('scroll', f, { passive: true })
    return () => removeEventListener('scroll', f)
  }, [c, dark])
  useEffect(() => () => paint(''), [])
}
