import { useState } from 'react'
import { api } from '../api'
import { isWide, viewed } from '../device'
import { useEndless } from '../feed'
import { Seg } from '../Filters'
import type { Ask } from '../Ask'
import { readLS, writeLS } from '../lib'
import { Empty, Failed, FlatCard, FlatSkeleton } from '../ui'

// what was typed stays while the tab lives: «back» from a flat must not lose it
let kept: Ask = { deal: readLS<string>('kvart_deal', 'rent') === 'sale' ? 'sale' : 'rent', q: '', max: '', rooms: '', area: '' }
export function useAsk() {
  const [a, setA] = useState(kept)
  return [a, (p: Partial<Ask>) => setA((x) => { kept = { ...x, ...p }; if (p.deal) writeLS('kvart_deal', p.deal); return kept })] as const
}

let signals: { viewed: number[]; liked: number[] } | null = null
/** The personal feed grows by a tap: under it there are still districts, articles and the footer. */
export function Feed({ liked, type }: { liked: Set<number>; type: string }) {
  const [deal, setDeal] = useState(() => readLS('kvart_feed', 'all'))
  // what the person likes is read once per visit to the page: the order must not jump while scrolling
  const [me] = useState(() => (type === 'POP' && signals ? signals : (signals = { viewed: viewed(), liked: [...liked].reverse() })))
  const l = useEndless(`feed:${deal}:${me.viewed.join()}:${me.liked.join()}`, (page, signal) => api('/api/feed', { body: { deal, page, limit: isWide() ? 12 : 6, ...me }, signal }), true, true)
  if (l.items && !l.items.length && deal === 'all') return null
  return (
    <section className="sect w feed"><div className="sech"><h2 className="hb">Лента</h2><Seg value={deal} set={(v) => { setDeal(v); writeLS('kvart_feed', v) }} items={[['all', 'Для вас'], ['rent', 'Аренда'], ['sale', 'Продажа']]} /></div>
      {l.err && !l.items ? <Failed retry={l.retry} /> : l.items?.length === 0 ? <Empty title="Здесь пока пусто" text="Объявления скоро появятся." /> : <div className="g4">{l.items ? l.items.map((c) => <FlatCard key={c.id} c={c} when />) : [0, 1, 2, 3].map((i) => <FlatSkeleton key={i} />)}</div>}
      {l.items && l.more && <button className="btn sec all" aria-busy={l.busy} disabled={l.busy} onClick={l.retry}>{l.busy ? <i className="spin" /> : l.err ? 'Попробовать снова' : 'Показать ещё'}</button>}
    </section>
  )
}
