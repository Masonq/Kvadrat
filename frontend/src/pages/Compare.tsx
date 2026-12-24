import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { IconCheck, IconMinus } from '@tabler/icons-react'
import { api, type Bench, type Card } from '../api'
import { ago, comma, near, per, perM2, price, size, sum } from '../lib'
import { useStore } from '../store'
import { Empty, Failed, Heart, Photo, Top, useLoad, useTitle } from '../ui'

type X = Card & { elevator: boolean | null; parking: boolean | null; terrace: boolean | null; ac: boolean | null; deposit: number | null; bench: Bench | null }
const FURN: Record<string, string> = { yes: 'Есть', semi: 'Частично', no: 'Нет' }

/** Two or three flats side by side. The label stands above its row, so three columns fit a narrow phone. */
export default function Compare() {
  useTitle('Сравнение')
  useStore()      // redraw when the currency changes
  const [sp] = useSearchParams()
  const ids = (sp.get('ids') || '').split(',').map(Number).filter(Boolean).slice(0, 3)
  const { d, err, reload } = useLoad<{ items: X[] }>(() => api('/api/compare', { body: { ids } }), [ids.join()])
  const l = d?.items || []
  const best = (f: (x: X) => number | null, low = true) => { const v = l.map(f).filter((x): x is number => x != null); return v.length > 1 && new Set(v).size > 1 ? (low ? Math.min(...v) : Math.max(...v)) : null }
  const Row = ({ t, f, win }: { t: string; f: (x: X) => ReactNode; win?: (x: X) => boolean }) => {
    const c = l.map(f)
    return c.every((x) => x == null || x === '') ? null : <div className="cmp-r"><h3>{t}</h3>{l.map((x, i) => <span key={x.id} className={win?.(x) ? 'win' : ''}>{c[i] == null || c[i] === '' ? <small>не указано</small> : c[i]}</span>)}</div>
  }
  const yes = (v: boolean | null) => (v == null ? null : v ? <IconCheck size={22} stroke={2.6} className="green" aria-label="Есть" /> : <IconMinus size={20} aria-label="Нет" />)
  const same = l.every((x) => x.deal === l[0]?.deal)
  const lp = same ? best((x) => x.price) : null, lm = same ? best((x) => x.price_m2) : null, bm = best((x) => x.m2, false)
  return (
    <main className="page"><Top title="Сравнение" back="/favorites" />
      {err ? <Failed retry={reload} /> : !d ? <div className="mine sk" /> : l.length < 2 ? <Empty art="h_key" title="Нечего сравнивать" text="Выберите две или три квартиры в избранном."><Link className="btn peach" to="/favorites">К избранному</Link></Empty> : (
        <div className="cmp" style={{ '--n': l.length } as any}>
          <div className="cmp-r cmp-h">{l.map((x) => <div key={x.id} className="cmp-c"><Link to={`/l/${x.id}`}><Photo src={x.photos[0]} />{x.active === false && <em className="gone">Снято с публикации</em>}<b>{price(x.price)}</b><small>{x.price != null && per(x.deal)}</small></Link><Heart id={x.id} /></div>)}</div>
          <Row t="Цена для района" f={(x) => x.bench && <i className={`fv ${x.bench.verdict}`}>{x.bench.verdict === 'ok' ? 'Обычная' : x.bench.verdict === 'odd' ? 'Намного дешевле обычного' : x.bench.verdict === 'low' ? `На ${-x.bench.delta}% дешевле` : `На ${x.bench.delta}% дороже`}</i>} />
          <Row t="За м²" f={(x) => x.price_m2 && x.deal !== 'daily' && perM2(x.price_m2)} win={(x) => lm != null && x.price_m2 === lm} />
          <Row t="Залог" f={(x) => x.deposit && sum(x.deposit)} />
          <Row t="Площадь" f={(x) => x.m2 && `${size(x.m2)} м²`} win={(x) => bm != null && x.m2 === bm} />
          <Row t="Комнат" f={(x) => x.rooms != null && (x.rooms <= 0.5 ? 'Студия' : comma(x.rooms))} />
          <Row t="Район" f={(x) => near(x)} />
          <Row t="Этаж" f={(x) => x.floor != null && (x.total_floors ? `${Math.max(0, x.floor)} из ${x.total_floors}` : Math.max(0, x.floor))} />
          <Row t="Мебель" f={(x) => x.furnished && FURN[x.furnished]} />
          <Row t="Лифт" f={(x) => yes(x.elevator)} /><Row t="Балкон" f={(x) => yes(x.terrace)} /><Row t="Кондиционер" f={(x) => yes(x.ac)} /><Row t="Парковка" f={(x) => yes(x.parking)} /><Row t="Можно с питомцем" f={(x) => yes(x.pets)} />
          <Row t="Обновлено" f={(x) => ago(x.posted_at)} />
          {lp != null && <p className="soft">Зелёным отмечено самое выгодное в строке. Если что-то не указано, спросите хозяина.</p>}
        </div>)}
    </main>
  )
}
