import { Link } from 'react-router-dom'
import { IconChevronRight } from '@tabler/icons-react'
import { HOUSE } from './Logo'

/** What Kvart itself advises, not the owner of a flat: one look for all the advice on the site. With `to` all of it is a link. */
export function Memo({ t, x, to }: { t: string; x: string; to?: string }) {
  const all = <><span className="mm"><svg width="34" height="33" viewBox="140 10 94 90" aria-hidden><path fill="#AF3A22" fillRule="evenodd" d={HOUSE} /></svg>Памятка Kvart</span><b>{t}</b><span>{x}</span>{to && <IconChevronRight className="mm-r" size={20} stroke={1.8} />}</>
  return to ? <Link to={to} className="memo">{all}</Link> : <div className="memo" role="note">{all}</div>
}
