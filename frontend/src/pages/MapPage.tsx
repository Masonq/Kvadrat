import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { IconAdjustmentsHorizontal, IconList } from '@tabler/icons-react'
import { filterCount, fromQuery, toQuery, type Filters } from '../api'
import { FilterSheet } from '../Filters'
import { MapView } from '../MapView'
import { Top, useTitle } from '../ui'

export default function MapPage() {
  useTitle('Карта')
  const nav = useNavigate()
  const [sp, setSp] = useSearchParams()
  const { f, sort } = useMemo(() => fromQuery(sp), [sp])
  const [sheet, setSheet] = useState(false)
  const go = (n: Filters) => setSp(new URLSearchParams(toQuery(n, sort)), { replace: true })
  const n = filterCount(f)
  return (
    <main className="mapp">
      <Top title="Карта" back={`/search?${toQuery(f, sort)}`} right={<>
        <button className={`round ${n ? 'on' : ''}`} aria-label="Фильтры" onClick={() => setSheet(true)}><IconAdjustmentsHorizontal size={22} />{n > 0 && <i>{n}</i>}</button>
        <button className="round" aria-label="Списком" onClick={() => nav(`/search?${toQuery(f, sort)}`)}><IconList size={22} /></button></>} />
      <MapView f={f} onPolygon={(polygon) => go({ ...f, polygon })} />
      <FilterSheet open={sheet} onClose={() => setSheet(false)} value={f} apply={go} />
    </main>
  )
}
