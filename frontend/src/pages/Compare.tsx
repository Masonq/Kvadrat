import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { IconColumns3 } from '@tabler/icons-react'
import { api, type Bench, type Card } from '../api'
import { useWide } from '../device'
import { comma, near, per, perM2, price, size, spot, sum, tinyTitle } from '../lib'
import { useStore } from '../store'
import { Empty, Failed, Photo, Top, useLoad, useTitle } from '../ui'

type X = Card & { elevator: boolean | null; parking: boolean | null; terrace: boolean | null; ac: boolean | null; deposit: number | null; bench: Bench | null }
const FURN: Record<string, string> = { yes: 'Есть', semi: 'Частично', no: 'Нет' }

/** Two or three flats side by side; the best in a row is green, what nobody knows is said plainly. */
export function Table({ ids }: { ids: number[] }) {
  const wide = useWide()
  useStore()      // redraw when the currency changes
  const { d, err, reload } = useLoad<{ items: X[] }>(() => api('/api/compare', { body: { ids } }), [ids.join()])
  if (err) return <Failed retry={reload} />
  if (!d) return <div className="mine sk" />
  const l = d.items, same = l.every((x) => x.deal === l[0]?.deal)
  const best = (f: (x: X) => number | null, low = true) => { const v = l.map(f).filter((x): x is number => x != null); return v.length > 1 && new Set(v).size > 1 ? (low ? Math.min(...v) : Math.max(...v)) : null }
  const row = (t: string, f: (x: X) => ReactNode, win?: (x: X) => boolean) => {
    const c = l.map(f)
    return c.every((x) => x == null || x === '' || x === false || x === 0) ? null : <tr key={t}><th scope="row">{t}</th>{l.map((x, i) => <td key={x.id} className={win?.(x) ? 'b' : ''}>{c[i] == null || c[i] === '' || c[i] === false || c[i] === 0 ? <span className="mut">Не указано</span> : c[i]}</td>)}</tr>
  }
  // «yes» is the best only when somebody of the others surely has none
  const has = (t: string, f: (x: X) => boolean | null) => row(t, (x) => { const v = f(x); return v == null ? null : v ? 'Есть' : 'Нет' }, (x) => f(x) === true && l.some((y) => f(y) === false))
  const lp = same ? best((x) => x.price) : null, lm = same ? best((x) => x.price_m2) : null, bm = best((x) => x.m2, false), ld = same ? best((x) => x.deposit) : null
  return (
    <div className="cmp"><table><thead><tr><th scope="col"><span className="mut">Лучшее зелёным</span></th>{l.map((x) => <th scope="col" key={x.id}><Link to={`/l/${x.id}`}><Photo src={x.photos[0]} area={x.district} /><span><b className={lp != null && x.price === lp ? 'b' : ''}>{price(x.price)}</b>{x.active === false ? <em>Снято</em> : wide ? <>{[tinyTitle(x.rooms), x.m2 && `${size(x.m2)} м²`].filter(Boolean).join(', ')}</> : x.m2 ? `${size(x.m2)} м²` : tinyTitle(x.rooms)}<small>{wide ? spot(x) : near(x)}</small></span></Link></th>)}</tr></thead>
      <tbody>
        {wide && row('Цена', (x) => x.price != null && `${price(x.price)} ${per(x.deal)}`, (x) => lp != null && x.price === lp)}
        {row('Цена для района', (x) => x.bench && (x.bench.verdict === 'ok' ? 'Обычная' : x.bench.verdict === 'odd' ? 'Намного дешевле обычного' : x.bench.verdict === 'low' ? `На ${-x.bench.delta}% дешевле` : `На ${x.bench.delta}% дороже`))}
        {row('За м²', (x) => x.price_m2 && x.deal !== 'daily' && perM2(x.price_m2), (x) => lm != null && x.price_m2 === lm)}
        {row('Площадь', (x) => x.m2 && `${size(x.m2)} м²`, (x) => bm != null && x.m2 === bm)}
        {row('Комнаты', (x) => x.rooms != null && (x.rooms <= 0.5 ? 'Студия' : comma(x.rooms)))}
        {row('Этаж', (x) => x.floor != null && (x.total_floors ? `${Math.max(0, x.floor)} из ${x.total_floors}` : String(Math.max(0, x.floor))))}
        {row('Залог', (x) => x.deposit && sum(x.deposit), (x) => ld != null && x.deposit === ld)}
        {row('Мебель', (x) => x.furnished && FURN[x.furnished])}
        {has('Балкон', (x) => x.terrace)}{has('Лифт', (x) => x.elevator)}{has('Кондиционер', (x) => x.ac)}{has('Парковка', (x) => x.parking)}{has('Можно с питомцем', (x) => x.pets)}
      </tbody></table></div>
  )
}

export default function Compare() {
  useTitle('Сравнение')
  const [sp] = useSearchParams()
  const ids = (sp.get('ids') || '').split(',').map(Number).filter(Boolean).slice(0, 3)
  return (
    <main className="page"><Top title="Сравнение" back="/favorites" />
      {ids.length < 2 ? <Empty icon={IconColumns3} title="Нечего сравнивать" text="Выберите две или три квартиры в избранном."><Link className="btn drk" to="/favorites">К избранному</Link></Empty> : <Table ids={ids} />}</main>
  )
}
