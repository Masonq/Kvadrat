import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import * as maplibregl from 'maplibre-gl'
import {
  IconArrowLeft, IconArrowRight, IconCamera, IconCheck, IconChevronLeft, IconChevronRight, IconLoader2, IconMapPin, IconSparkles, IconTrash, IconX, IconGripVertical, IconHome, IconMoon, IconKey,
} from '@tabler/icons-react'
import { api, type City, type Contacts, type Deal } from '../api'
import { useStore } from '../store'
import { useT2 } from '../i18n2'
import { Seg } from '../components/ui'
import { ContactFields, LoginGate } from '../components/Auth'
import { STYLES } from '../components/MapView'
import { ROOM_OPTS } from '../components/FilterPanel'
import { num, roomsShort } from '../format'

type Draft = {
  id?: number; deal: Deal; city: City; address: string; lat: number | null; lng: number | null; exact: boolean; district: string | null
  price: string; m2: string; rooms: number | null; floor: string; total_floors: string; furnished: string | null
  pets: boolean; elevator: boolean; parking: boolean; terrace: boolean; ac: boolean; deposit: string
  description: string; photos: string[]; contacts: Contacts
}
const EMPTY: Draft = {
  deal: 'rent', city: 'beograd', address: '', lat: null, lng: null, exact: true, district: null, price: '', m2: '', rooms: null,
  floor: '', total_floors: '', furnished: null, pets: false, elevator: false, parking: false, terrace: false, ac: false, deposit: '',
  description: '', photos: [], contacts: {},
}
const CENTER: Record<City, [number, number]> = { beograd: [20.4612, 44.8125], 'novi-sad': [19.8452, 45.2551] }
const KEY = 'kv_post_draft'
const n = (s: string) => (s.trim() ? Number(s.replace(/[^\d.]/g, '')) : null)

export default function Post() {
  const { id } = useParams()
  const nav = useNavigate()
  const { t, user, askLogin, toast, lang } = useStore()
  const t2 = useT2()
  const [d, setD] = useState<Draft>(() => {
    if (id) return EMPTY
    try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) || '{}') } } catch { return EMPTY }
  })
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState(1)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const up = (p: Partial<Draft>) => { setErr(''); setD((x) => ({ ...x, ...p })) }

  useEffect(() => { if (!user) askLogin() }, [user, askLogin])
  // prefill contacts from the profile; load the listing when editing
  useEffect(() => {
    if (!user) return
    api<{ contacts: Contacts; phone: string | null }>('/api/profile').then((p) => {
      setD((x) => (Object.keys(x.contacts || {}).some((k) => (x.contacts as any)[k]) ? x : { ...x, contacts: { ...p.contacts, phone: p.contacts.phone || p.phone || '' } }))
    }).catch(() => {})
    if (id) {
      api<{ items: any[] }>('/api/my/listings').then((r) => {
        const x = r.items.find((i) => i.id === Number(id))
        if (!x) return
        setD({
          id: x.id, deal: x.deal, city: x.city, address: x.address || '', lat: x.lat, lng: x.lng, exact: x.geo_exact, district: x.district,
          price: String(x.price ?? ''), m2: String(x.m2 ?? ''), rooms: x.rooms, floor: x.floor != null ? String(x.floor) : '',
          total_floors: x.total_floors != null ? String(x.total_floors) : '', furnished: x.furnished, pets: !!x.pets, elevator: !!x.elevator,
          parking: !!x.parking, terrace: !!x.terrace, ac: !!x.ac, deposit: x.deposit ? String(x.deposit) : '',
          description: x.description || '', photos: x.photos || [], contacts: x.contacts || {},
        })
      }).catch(() => {})
    }
  }, [user, id])
  useEffect(() => { if (!id) try { localStorage.setItem(KEY, JSON.stringify(d)) } catch { /* */ } }, [d, id])

  const steps = [t2.s_type, t2.s_where, t2.s_params, t2.s_photos, t2.s_text, t2.s_contacts, t2.s_preview]
  const check = (s: number): string => {
    if (s === 1 && (d.lat == null || d.lng == null)) return t2.err_place
    if (s === 2) { const p = n(d.price); if (!p || p < (d.deal === 'daily' ? 10 : d.deal === 'rent' ? 80 : 10000)) return t2.err_price }
    if (s === 3 && d.photos.length < 3) return t2.err_photos
    if (s === 5 && !Object.values(d.contacts || {}).some((v) => v && String(v).trim())) return t2.err_contacts
    return ''
  }
  const go = (to: number) => {
    if (to > step) { const e = check(step); if (e) { setErr(e); return } }
    setDir(to > step ? 1 : -1); setErr(''); setStep(to)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const publish = async () => {
    for (let s = 0; s < 6; s++) { const e = check(s); if (e) { setErr(e); setStep(s); return } }
    setBusy(true)
    try {
      const body = {
        id: d.id, deal: d.deal, city: d.city, address: d.address, lat: d.lat, lng: d.lng, exact: d.exact, price: n(d.price), m2: n(d.m2),
        rooms: d.rooms, floor: n(d.floor), total_floors: n(d.total_floors), furnished: d.furnished, pets: d.pets, elevator: d.elevator,
        parking: d.parking, terrace: d.terrace, ac: d.ac, deposit: n(d.deposit), description: d.description, photos: d.photos, contacts: d.contacts,
      }
      const r = await api<{ id: number; status: string }>('/api/my/listings', { body })
      try { localStorage.removeItem(KEY) } catch { /* */ }
      if (r.status === 'pending') toast(t2.pending_note)
      nav('/my', { replace: true })
    } catch (e: any) {
      const m = String(e?.message || '')
      setErr(m.includes('402') || m.includes('limit') ? t2.err_limit : m.includes('photos') ? t2.err_photos : m.includes('price') ? t2.err_price : m.includes('contacts') ? t2.err_contacts : 'Error')
    }
    setBusy(false)
  }

  if (!user) return <div className="page post"><LoginGate title={t2.pw_title} sub={t2.my_empty_s} /></div>
  return (
    <div className="page post">
      <div className="post-top">
        <button className="icon-btn" onClick={() => (step ? go(step - 1) : nav(-1))} aria-label="back"><IconArrowLeft size={20} /></button>
        <div className="post-title"><b>{id ? t2.pw_edit : t2.pw_title}</b><span>{steps[step]} · {step + 1}/{steps.length}</span></div>
        <span style={{ width: 40 }} />
      </div>
      <div className="post-prog"><motion.i animate={{ width: `${((step + 1) / steps.length) * 100}%` }} transition={{ type: 'spring', stiffness: 260, damping: 30 }} /></div>

      <div className="post-body">
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.section key={step} custom={dir} className="post-step"
            initial={{ opacity: 0, x: dir * 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -40 }}
            transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}>
            <h2>{steps[step]}</h2>
            {step === 0 && (
              <div className="post-grid">
                <div className="deal-cards">
                  {([['rent', IconKey, t2.t_sell, t2.t_sell_s], ['daily', IconMoon, t.deal_daily, t2.t_daily_s], ['sale', IconHome, t2.t_sale, t2.t_sale_s]] as const).map(([v, I, title, sub]) => (
                    <button key={v} type="button" className={`deal-card ${d.deal === v ? 'on' : ''}`} onClick={() => up({ deal: v as Deal })}>
                      <span className="deal-ic"><I size={24} /></span>
                      <span className="deal-txt"><b>{title}</b><small>{sub}</small></span>
                      <span className="ob-check">{d.deal === v && <IconCheck size={15} stroke={3} />}</span>
                    </button>
                  ))}
                </div>
                <div className="pf"><span>{t2.city_h}</span>
                  <Seg id="pc" value={d.city} onChange={(v: City) => up({ city: v, lat: null, lng: null, district: null })} options={[{ v: 'beograd', label: t.city_beograd }, { v: 'novi-sad', label: t.city_novi_sad }]} />
                </div>
              </div>
            )}
            {step === 1 && <WhereStep d={d} up={up} />}
            {step === 2 && (
              <div className="post-grid">
                <label className="pf"><span>{t2.price}, € {d.deal === 'rent' ? t.per_rent : d.deal === 'daily' ? t.per_daily : ''}</span>
                  <input className="input tnum" inputMode="numeric" value={d.price} onChange={(e) => up({ price: e.target.value.replace(/[^\d]/g, '') })} placeholder={d.deal === 'sale' ? '150000' : d.deal === 'daily' ? '50' : '700'} />
                </label>
                <div className="pf-row">
                  <label className="pf"><span>{t2.area}, m²</span><input className="input tnum" inputMode="decimal" value={d.m2} onChange={(e) => up({ m2: e.target.value })} placeholder="45" /></label>
                  <label className="pf"><span>{t2.floor}</span><input className="input tnum" inputMode="numeric" value={d.floor} onChange={(e) => up({ floor: e.target.value.replace(/\D/g, '') })} placeholder="3" /></label>
                  <label className="pf"><span>{t2.of_floors}</span><input className="input tnum" inputMode="numeric" value={d.total_floors} onChange={(e) => up({ total_floors: e.target.value.replace(/\D/g, '') })} placeholder="5" /></label>
                </div>
                <div className="pf"><span>{t2.rooms}</span>
                  <div className="chips-wrap">{ROOM_OPTS.map((r) => <button key={r} type="button" className={`chip ${d.rooms === r ? 'on' : ''}`} onClick={() => up({ rooms: r })}>{roomsShort(r, t)}</button>)}</div>
                </div>
                <div className="pf"><span>{t2.furn}</span>
                  <div className="chips-wrap">{([['yes', t2.furn_yes], ['semi', t2.furn_semi], ['no', t2.furn_no]] as const).map(([v, l]) => <button key={v} type="button" className={`chip ${d.furnished === v ? 'on' : ''}`} onClick={() => up({ furnished: v })}>{l}</button>)}</div>
                </div>
                <div className="pf"><span>{t2.features}</span>
                  <div className="chips-wrap">
                    {([['pets', t2.feat_pets], ['elevator', t2.feat_elev], ['parking', t2.feat_park], ['terrace', t2.feat_terr], ['ac', t2.feat_ac]] as const).map(([k, l]) => (
                      <button key={k} type="button" className={`chip ${d[k] ? 'on' : ''}`} onClick={() => up({ [k]: !d[k] } as Partial<Draft>)}>{d[k] && <IconCheck size={15} stroke={3} />}{l}</button>
                    ))}
                  </div>
                </div>
                {d.deal === 'rent' && <label className="pf"><span>{t2.deposit}, €</span><input className="input tnum" inputMode="numeric" value={d.deposit} onChange={(e) => up({ deposit: e.target.value.replace(/\D/g, '') })} placeholder="700" /></label>}
              </div>
            )}
            {step === 3 && <PhotosStep photos={d.photos} set={(p) => up({ photos: p })} />}
            {step === 4 && (
              <div className="post-grid">
                <textarea className="input post-text" rows={9} value={d.description} placeholder={t2.desc_ph} onChange={(e) => up({ description: e.target.value })} />
                <AiButton d={d} lang={lang} onText={(s) => up({ description: s })} />
              </div>
            )}
            {step === 5 && (
              <div className="post-grid ob-form">
                <p className="muted">{t2.contacts_hint}</p>
                <ContactFields value={d.contacts} onChange={(c) => up({ contacts: c })} />
              </div>
            )}
            {step === 6 && <Preview d={d} />}
          </motion.section>
        </AnimatePresence>
        <AnimatePresence>{err && <motion.p className="post-err" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{err}</motion.p>}</AnimatePresence>
      </div>

      <div className="post-bar">
        <button className="btn btn-ghost" onClick={() => (step ? go(step - 1) : nav(-1))}><IconChevronLeft size={18} />{t2.back}</button>
        {step < steps.length - 1
          ? <button className="btn btn-primary" onClick={() => go(step + 1)}>{t2.next}<IconChevronRight size={18} /></button>
          : <button className="btn btn-accent" onClick={publish} disabled={busy}>{busy ? <><IconLoader2 size={18} className="spin" />{t2.publishing}</> : <>{d.id ? t2.save : t2.publish}<IconArrowRight size={18} /></>}</button>}
      </div>
    </div>
  )
}

function WhereStep({ d, up }: { d: Draft; up: (p: Partial<Draft>) => void }) {
  const t2 = useT2()
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const marker = useRef<maplibregl.Marker | null>(null)
  const [q, setQ] = useState(d.address)
  const [items, setItems] = useState<{ label: string; sub: string; lat: number; lng: number; exact: boolean }[]>([])
  const [focus, setFocus] = useState(false)
  const dref = useRef(d)
  dref.current = d

  const place = useCallback((lng: number, lat: number, fly = true) => {
    const m = map.current
    if (!m) return
    if (!marker.current) {
      const el = document.createElement('div')
      el.className = 'pin'
      el.innerHTML = '<i></i>'
      marker.current = new maplibregl.Marker({ element: el, draggable: true, anchor: 'bottom' }).setLngLat([lng, lat]).addTo(m)
      marker.current.on('dragend', () => {
        const p = marker.current!.getLngLat()
        up({ lat: p.lat, lng: p.lng })
        api<{ district: string | null }>(`/api/geo/district?city=${dref.current.city}&lat=${p.lat}&lng=${p.lng}`).then((r) => up({ district: r.district })).catch(() => {})
      })
    } else marker.current.setLngLat([lng, lat])
    if (fly) m.flyTo({ center: [lng, lat], zoom: 16, duration: 900 })
  }, [up])

  useEffect(() => {
    if (!box.current) return
    const m = new maplibregl.Map({ container: box.current, style: STYLES.dark, center: d.lng ? [d.lng, d.lat!] : CENTER[d.city], zoom: d.lng ? 16 : 11.5, attributionControl: { compact: true } })
    m.touchZoomRotate.disableRotation()
    m.dragRotate.disable()
    map.current = m
    m.on('load', () => { if (dref.current.lng != null) place(dref.current.lng, dref.current.lat!, false) })
    m.on('click', (e) => {
      place(e.lngLat.lng, e.lngLat.lat, false)
      up({ lat: e.lngLat.lat, lng: e.lngLat.lng })
      api<{ district: string | null }>(`/api/geo/district?city=${dref.current.city}&lat=${e.lngLat.lat}&lng=${e.lngLat.lng}`).then((r) => up({ district: r.district })).catch(() => {})
    })
    return () => { m.remove(); map.current = null; marker.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (q.trim().length < 3 || q === d.address) { setItems([]); return }
    const tm = setTimeout(() => {
      api<{ items: typeof items }>(`/api/geo/search?city=${d.city}&q=${encodeURIComponent(q)}`).then((r) => setItems(r.items)).catch(() => {})
    }, 350)
    return () => clearTimeout(tm)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, d.city])

  return (
    <div className="post-grid">
      <div className="addr">
        <IconMapPin size={18} />
        <input className="input" value={q} placeholder={t2.addr_ph} onChange={(e) => setQ(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)} />
        {q && <button className="addr-x" onClick={() => { setQ(''); setItems([]) }}><IconX size={16} /></button>}
        <AnimatePresence>
          {focus && items.length > 0 && (
            <motion.ul className="addr-list" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
              {items.map((it, i) => (
                <li key={i}><button onMouseDown={(e) => e.preventDefault()} onClick={() => {
                  setQ(it.label); setItems([]); up({ address: it.label, lat: it.lat, lng: it.lng }); place(it.lng, it.lat)
                  api<{ district: string | null }>(`/api/geo/district?city=${d.city}&lat=${it.lat}&lng=${it.lng}`).then((r) => up({ district: r.district })).catch(() => {})
                }}><b>{it.label}</b>{it.sub && <span>{it.sub}</span>}</button></li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>
      </div>
      <div className="post-map" ref={box} />
      <p className="muted small">{t2.addr_hint}{d.district ? ` · ${d.district}` : ''}</p>
      <label className="check-row"><input type="checkbox" checked={!d.exact} onChange={(e) => up({ exact: !e.target.checked })} /> {t2.hide_exact}</label>
    </div>
  )
}

function PhotosStep({ photos, set }: { photos: string[]; set: (p: string[]) => void }) {
  const t2 = useT2()
  const [loading, setLoading] = useState(0)
  const inp = useRef<HTMLInputElement>(null)
  const ref = useRef(photos)
  ref.current = photos
  const add = async (files: FileList | null) => {
    if (!files) return
    const list = [...files].slice(0, 20 - ref.current.length)
    setLoading(list.length)
    for (const f of list) {
      const fd = new FormData()
      fd.append('file', f)
      try {
        const r = await fetch('/api/upload', { method: 'POST', body: fd, headers: { Authorization: `Bearer ${localStorage.getItem('kv_token') || ''}` } })
        if (r.ok) { const j = await r.json(); set([...ref.current, j.url]) }
      } catch { /* */ }
      setLoading((x) => x - 1)
    }
  }
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const [dragId, setDragId] = useState<string | null>(null)
  const onEnd = (e: DragEndEvent) => {
    setDragId(null)
    const { active, over } = e
    if (!over || active.id === over.id) return
    set(arrayMove(photos, photos.indexOf(String(active.id)), photos.indexOf(String(over.id))))
    navigator.vibrate?.(8)
  }
  return (
    <div className="post-grid">
      <p className="muted small">{t2.ph_hint}</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={(e) => { setDragId(String(e.active.id)); navigator.vibrate?.(12) }} onDragEnd={onEnd} onDragCancel={() => setDragId(null)}>
        <SortableContext items={photos} strategy={rectSortingStrategy}>
          <div className="ph-grid">
            {photos.map((p, i) => <SortPhoto key={p} id={p} cover={i === 0} label={t2.ph_cover} onRemove={() => set(photos.filter((x) => x !== p))} />)}
            {Array.from({ length: loading }, (_, i) => <div key={`l${i}`} className="ph ph-load skeleton"><IconLoader2 size={22} className="spin" /></div>)}
            {photos.length < 20 && (
              <button className="ph ph-add" onClick={() => inp.current?.click()}>
                <IconCamera size={26} /><span>{t2.ph_add}</span>
              </button>
            )}
          </div>
        </SortableContext>
        <DragOverlay dropAnimation={{ duration: 220, easing: 'cubic-bezier(.32,.72,0,1)' }}>
          {dragId && <div className="ph ph-lift"><img src={dragId} alt="" /></div>}
        </DragOverlay>
      </DndContext>
      <input ref={inp} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = '' }} />
    </div>
  )
}

function SortPhoto({ id, cover, label, onRemove }: { id: string; cover: boolean; label: string; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <div ref={setNodeRef} className={`ph ph-sort ${isDragging ? 'dragging' : ''}`} style={{ transform: CSS.Transform.toString(transform), transition }} {...attributes} {...listeners}>
      <img src={id} alt="" draggable={false} />
      {cover && <span className="ph-cover">{label}</span>}
      <button className="ph-del" onPointerDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} onClick={onRemove} aria-label="remove"><IconTrash size={15} /></button>
      <span className="ph-grip" aria-hidden><IconGripVertical size={14} /></span>
    </div>
  )
}

function AiButton({ d, lang, onText }: { d: Draft; lang: string; onText: (s: string) => void }) {
  const t2 = useT2()
  const [busy, setBusy] = useState(false)
  return (
    <button className="btn btn-ghost ai-btn" disabled={busy} onClick={async () => {
      setBusy(true)
      try {
        const r = await api<{ text: string }>('/api/ai/describe', { body: { text: d.description, lang, facts: {
          deal: d.deal, city: d.city, district: d.district, address: d.address, price: d.price, m2: d.m2, rooms: d.rooms, floor: d.floor,
          total_floors: d.total_floors, furnished: d.furnished, pets: d.pets, elevator: d.elevator, parking: d.parking, terrace: d.terrace, ac: d.ac, deposit: d.deposit } } })
        onText(r.text)
      } catch { /* */ }
      setBusy(false)
    }}>
      {busy ? <IconLoader2 size={18} className="spin" /> : <IconSparkles size={18} />}{busy ? t2.ai_wait : t2.ai_btn}
    </button>
  )
}

function Preview({ d }: { d: Draft }) {
  const { t } = useStore()
  const per = d.deal === 'rent' ? t.per_rent : d.deal === 'daily' ? t.per_daily : ''
  return (
    <div className="pv">
      <div className="pv-card">
        {d.photos[0] && <img src={d.photos[0]} alt="" />}
        <div className="pv-info">
          <b className="tnum">€ {num(Number(d.price) || 0)} <small>{per}</small></b>
          <span>{[d.district, d.address].filter(Boolean).join(' · ')}</span>
          <small>{[d.rooms != null ? roomsShort(d.rooms, t) : null, d.m2 ? `${d.m2} m²` : null, d.floor ? `${d.floor}/${d.total_floors || '?'}` : null].filter(Boolean).join(' · ')}</small>
        </div>
      </div>
      {d.description && <p className="pv-desc">{d.description}</p>}
    </div>
  )
}
