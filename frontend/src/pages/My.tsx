import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { IconArrowUp, IconCheck, IconEye, IconHeart, IconMessageCircle, IconPencil, IconPlus, IconRefresh, IconTrash } from '@tabler/icons-react'
import { api } from '../api'
import { useStore } from '../store'
import { f2, useT2 } from '../i18n2'
import { LoginGate } from '../components/Auth'
import { Stats } from '../components/Stats'
import { num, priceParts, roomsLabel } from '../format'

type Mine = {
  id: number; status: string; price: number; deal: any; district: string | null; address: string | null; rooms: number | null; m2: number | null
  photos: string[]; views: number; favs: number; contact_clicks: number; expires_at: string | null; bumped_at: string | null; reject_reason: string | null
}

export default function My() {
  const { t, user, askLogin, toast } = useStore()
  const t2 = useT2()
  const nav = useNavigate()
  const [items, setItems] = useState<Mine[] | null>(null)
  const [armDel, setArmDel] = useState<number | null>(null)
  const [prof, setProf] = useState<{ limit: number | null; active_count: number; bump_credits: number } | null>(null)
  const load = () => {
    api<{ items: Mine[] }>('/api/my/listings').then((r) => setItems(r.items)).catch(() => setItems([]))
    api('/api/profile').then(setProf).catch(() => {})
  }
  useEffect(() => { if (user) load(); else askLogin() }, [user]) // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (x: Mine, a: string) => {
    if (a === 'delete' && armDel !== x.id) { setArmDel(x.id); setTimeout(() => setArmDel((v) => (v === x.id ? null : v)), 3000); return }
    try {
      const r = await api<Mine>(`/api/my/listings/${x.id}/${a}`, { method: 'POST' })
      setItems((list) => (a === 'delete' ? list!.filter((i) => i.id !== x.id) : list!.map((i) => (i.id === x.id ? { ...i, ...r } : i))))
      if (a === 'bump') toast(t2.bumped)
      api('/api/profile').then(setProf).catch(() => {})
    } catch (e: any) {
      if (e?.status === 429) toast(t2.bump_wait)
      else if (e?.status === 402) toast(t2.err_limit)
    }
  }
  const st: Record<string, string> = { active: t2.st_active, pending: t2.st_pending, rejected: t2.st_rejected, closed: t2.st_closed }
  const days = (iso: string | null) => (iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 864e5)) : 0)

  if (!user) return <div className="page my"><LoginGate title={t2.my} /></div>
  return (
    <div className="page my">
      <div className="my-head">
        <div>
          <h1>{t2.my}</h1>
          {prof && <p className="muted">{prof.limit == null ? t2.unlimited : f2(t2.limit_of, prof.active_count, prof.limit)}</p>}
        </div>
        <Link to="/post" className="btn btn-accent"><IconPlus size={18} />{t2.post}</Link>
      </div>
      {prof && prof.limit != null && (
        <div className="my-limit"><motion.i initial={{ width: 0 }} animate={{ width: `${Math.min(100, (prof.active_count / prof.limit) * 100)}%` }} /></div>
      )}
      {items && items.length === 0 && (
        <motion.div className="my-empty" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <span className="lg-ic"><IconPlus size={30} /></span>
          <h3>{t2.my_empty}</h3><p className="muted">{t2.my_empty_s}</p>
          <Link to="/post" className="btn btn-accent">{t2.post}</Link>
        </motion.div>
      )}
      {items && items.length > 0 && <Stats />}
      <div className="my-list">
        <AnimatePresence initial={false}>
          {(items || []).map((x, i) => {
            const { main, per } = priceParts(x.price, x.deal, t)
            return (
              <motion.article layout key={x.id} className={`my-item st-${x.status}`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0, transition: { delay: i * 0.04 } }} exit={{ opacity: 0, scale: 0.96 }}>
                <Link to={`/l/${x.id}`} className="my-ph">{x.photos[0] && <img src={x.photos[0]} alt="" />}<span className={`my-st ${x.status}`}>{st[x.status] || x.status}</span></Link>
                <div className="my-main">
                  <b className="tnum">{main}<small>{per}</small></b>
                  <span>{[roomsLabel(x.rooms, t), x.m2 ? `${x.m2} m²` : null, x.district].filter(Boolean).join(' · ')}</span>
                  <div className="my-stats tnum">
                    <span><IconEye size={15} />{num(x.views)}</span>
                    <span><IconHeart size={15} />{num(x.favs)}</span>
                    <span><IconMessageCircle size={15} />{num(x.contact_clicks)}</span>
                  {x.status === 'active' && <span className="dim">{f2(t2.expires, days(x.expires_at))}</span>}
                  </div>
                  {x.status === 'rejected' && x.reject_reason && <p className="my-reason">{x.reject_reason}</p>}
                </div>
                <div className="my-actions">
                  {x.status === 'active' && <button className="chip" onClick={() => act(x, 'bump')}><IconArrowUp size={15} />{t2.bump}{prof?.bump_credits ? ` · ${prof.bump_credits}` : ''}</button>}
                  {x.status === 'active' && <button className="chip" onClick={() => act(x, 'close')}><IconCheck size={15} />{t2.close}</button>}
                    {(x.status === 'closed' || (x.status === 'active' && days(x.expires_at) < 7)) && <button className="chip" onClick={() => act(x, 'renew')}><IconRefresh size={15} />{t2.renew}</button>}
                  <button className="chip" onClick={() => nav(`/post/${x.id}`)}><IconPencil size={15} />{t2.edit}</button>
                    <button className={`chip chip-danger ${armDel === x.id ? 'armed' : ''}`} onClick={() => act(x, 'delete')} aria-label={t2.del}><IconTrash size={15} />{armDel === x.id && t2.del_q}</button>
                </div>

              </motion.article>
            )
          })}
        </AnimatePresence>
      </div>
    </div>
  )
}
