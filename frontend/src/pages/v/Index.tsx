import { Link } from 'react-router-dom'
import { IconArrowUpRight } from '@tabler/icons-react'
import { VARIANTS } from './shared'
import './variants.css'

export default function VariantsIndex() {
  return (
    <div className="vidx">
      <h1>Kvadrat — 6 направлений дизайна</h1>
      <p>Живые прототипы на настоящих объявлениях. Внизу каждого — переключатель 1–6.</p>
      <div className="vidx-list">
        {VARIANTS.map((v) => (
          <Link key={v.n} to={`/v/${v.n}`} className={`vidx-item vi${v.n}`}>
            <span className="vidx-n">{v.n}</span>
            <span className="vidx-t"><b>{v.name}</b><small>{v.note}</small></span>
            <IconArrowUpRight size={20} />
          </Link>
        ))}
      </div>
    </div>
  )
}
