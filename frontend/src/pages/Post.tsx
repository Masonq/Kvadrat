import { EASE } from '../Sheet'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { IconAlertTriangle, IconCameraPlus, IconCircleCheck, IconMapPin, IconStar, IconX } from '@tabler/icons-react'
import { before, useBack } from '../back'
import { api, upload } from '../api'
import { Seg } from '../Filters'
import { AMEN, district, errText, num, readLS, writeLS } from '../lib'
import { useStore } from '../store'
import { Btn, Field, Photo, Switch, Top, useTitle } from '../ui'

interface F { id?: number; deal: string; city: string; address: string; lat: number | null; lng: number | null; exact: boolean; price: string; deposit: string; m2: string; rooms: number | null; floor: string; total_floors: string; furnished: string; terrace: boolean; elevator: boolean; parking: boolean; ac: boolean; pets: boolean; description: string; photos: string[]; phone: string; telegram: string }
const NEW: F = { deal: 'rent', city: 'beograd', address: '', lat: null, lng: null, exact: false, price: '', deposit: '', m2: '', rooms: null, floor: '', total_floors: '', furnished: 'yes', terrace: false, elevator: false, parking: false, ac: false, pets: false, description: '', photos: [], phone: '', telegram: '' }
const LIM: Record<string, [number, number]> = { rent: [80, 20000], sale: [10000, 6000000] }
const STEPS = ['Где находится', 'О квартире', 'Удобства', 'Фотографии', 'Цена и описание', 'Контакты']
const n = (s: string) => (s ? Number(s.replace(/\D/g, '')) : null)
// «57,5» is a normal size: keep one decimal instead of turning it into 575
const size = (s: string) => s.replace('.', ',').replace(/[^\d,]/g, '').match(/^\d{1,4}(,\d?)?/)?.[0] || ''
const dec = (s: string) => Number(s.replace(',', '.')) || null
// photos keep the order they were picked in, whichever finishes uploading first
let count = 0
const rank = new Map<string, number>()
function placed(list: string[], url: string, no: number) {
  rank.set(url, no)
  const i = list.findIndex((p) => (rank.get(p) || 0) > no)
  return (i < 0 ? [...list, url] : [...list.slice(0, i), url, ...list.slice(i)]).slice(0, 20)
}
interface Up { no: number; key: string; url: string; p: number; file: File; bad?: string }

export default function Post() {
  const { id } = useParams()
  useTitle(id ? 'Изменить объявление' : 'Новое объявление')
  const nav = useNavigate()
  const { user, toast } = useStore()
  const [f, setF] = useState<F>(() => (id ? NEW : { ...NEW, phone: user?.phone || '', telegram: user?.username || '', ...readLS<Partial<F>>('kvart_draft', {}) }))
  const { back, finish } = useBack()
  // the step lives in the address: «back» on the phone returns to the previous step, not out of the form
  const [sp, setSp] = useSearchParams()
  const step = Math.min(5, Math.max(0, (Number(sp.get('step')) || 1) - 1))
  const prev = () => (before().split('?')[0] === location.pathname ? nav(-1) : setSp(step > 1 ? { step: String(step) } : {}, { replace: true }))
  const [touched, setT] = useState<Record<string, boolean>>({})
  const [ups, setUps] = useState<Up[]>([])
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [ready, setReady] = useState(!id)
  const [lost, setLost] = useState(false)
  useEffect(() => { scrollTo(0, 0) }, [step])
  const set = (p: Partial<F>) => setF((x) => ({ ...x, ...p }))
  const touch = (k: string) => setT((x) => ({ ...x, [k]: true }))
  useEffect(() => { if (!id && !done) writeLS('kvart_draft', f) }, [f, id, done])
  useEffect(() => {
    if (id) api('/api/my/listings').then((r) => {
      const x = r.items.find((y: any) => String(y.id) === id)
      if (!x) return nav('/my', { replace: true })
      setF({ ...NEW, ...Object.fromEntries(Object.keys(NEW).filter((k) => x[k] != null).map((k) => [k, typeof (NEW as any)[k] === 'string' ? String(x[k]) : x[k]])), id: x.id, exact: x.geo_exact, phone: x.contacts.phone || '', telegram: x.contacts.telegram || '', m2: size(String(x.m2 ?? '')) } as F)
      setReady(true)
    }).catch((e) => toast(errText(e)))
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  // the server cleans away the photos of a form left for long: take them out and ask for new ones
  const check = async () => {
    const { gone } = await api<{ gone: string[] }>('/api/my/photos', { body: { photos: f.photos } })
    if (!gone.length) return
    setF((x) => ({ ...x, photos: x.photos.filter((u) => !gone.includes(u)) }))
    setLost(true); setSp({ step: '4' }, { replace: true })
  }
  useEffect(() => { if (ready && f.photos.length) check().catch(() => {}) }, [ready]) // eslint-disable-line react-hooks/exhaustive-deps

  const p = n(f.price), m2 = dec(f.m2), [lo, hi] = LIM[f.deal] || LIM.rent
  const E = {
    address: f.lat == null && 'Выберите адрес из подсказок', rooms: f.rooms == null && 'Выберите количество комнат', m2: !(m2 && m2 > 10) && 'Площадь должна быть больше 10 м²',
    floor: n(f.floor) != null && n(f.total_floors) != null && n(f.floor)! > n(f.total_floors)! && 'Этаж больше, чем этажей в доме',
    photos: f.photos.length < 3 && 'Добавьте минимум 3 фотографии', price: !p ? 'Укажите цену' : (p < lo || p > hi) && `Проверьте цену: от ${num(lo)} до ${num(hi)} €`,
    description: f.description.trim().length < 50 && 'Описание слишком короткое (минимум 50 символов)',
    contacts: f.phone.replace(/\D/g, '').length < 8 && f.telegram.trim().length < 4 && 'Укажите телефон или Telegram',
  }
  const need: (keyof typeof E)[][] = [['address'], ['rooms', 'm2', 'floor'], [], ['photos'], ['price', 'description'], ['contacts']]
  const loading = ups.some((u) => !u.bad)
  const ok = need[step].every((k) => !E[k]) && !(step === 3 && loading)
  const e = (k: keyof typeof E) => touched[k] && E[k]

  const start = (file: File, key = Math.random().toString(36).slice(2)) => {
    setLost(false)
    const u: Up = { key, url: URL.createObjectURL(file), p: 0, file, no: ++count }
    setUps((x) => [...x.filter((y) => y.key !== key), u])
    upload(file, (q) => setUps((x) => x.map((y) => (y.key === key ? { ...y, p: q } : y))))
      .then((r) => { setF((x) => (x.photos.includes(r.url) ? x : { ...x, photos: placed(x.photos, r.url, u.no) })); setUps((x) => x.filter((y) => y.key !== key)); URL.revokeObjectURL(u.url) })
      .catch((err) => setUps((x) => x.map((y) => (y.key === key ? { ...y, bad: errText(err) } : y))))
  }
  const send = async () => {
    setBusy(true)
    try {
      await api('/api/my/listings', { body: { ...f, price: p, m2, floor: n(f.floor), total_floors: n(f.total_floors), deposit: f.deal === 'rent' ? n(f.deposit) : null, contacts: { ...(f.phone.trim() ? { phone: f.phone } : {}), ...(f.telegram.trim() ? { telegram: f.telegram.trim().replace(/^.*t\.me\//, '').replace('@', '') } : {}) } } })
      setDone(true); localStorage.removeItem('kvart_draft'); scrollTo(0, 0)
    } catch (err) { toast(errText(err)); if ((err as Error).message === 'photos gone') check().catch(() => {}) } finally { setBusy(false) }
  }
  if (done) return <main className="page narrow done"><IconCircleCheck size={56} stroke={1.3} className="green" /><h1>Объявление отправлено на проверку</h1><p>Мы напишем, когда оно будет опубликовано. Обычно это занимает до 24 часов.</p><button className="btn pri" onClick={() => finish('/my')}>В мои объявления</button></main>
  if (!ready) return <main className="page narrow"><Top title="Объявление" back="/my" /><div className="mine sk" /></main>
  return (
    <main className="page narrow post">
      <Top title={STEPS[step]} back={step ? prev : () => back(id ? '/my' : '/')} right={<span className="stepn">{step + 1}/6</span>} />
      <div className="prog" role="progressbar" aria-valuemin={1} aria-valuemax={6} aria-valuenow={step + 1}><motion.i animate={{ width: `${((step + 1) / 6) * 100}%` }} /></div>
      <AnimatePresence mode="wait">
        <motion.div key={step} className="form" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.28, ease: EASE }}>
          {step === 0 && <><Seg value={f.deal} set={(deal) => set({ deal })} items={[['rent', 'Сдаю'], ['sale', 'Продаю']]} /><Seg value={f.city} set={(city) => set({ city, address: '', lat: null, lng: null })} items={[['beograd', 'Белград'], ['novi-sad', 'Нови-Сад']]} /><Address f={f} set={set} err={e('address')} touch={() => touch('address')} /></>}
          {step === 1 && <>
            <div className={`field ${e('rooms') ? 'bad' : ''}`}><span>Комнаты</span><div className="chips">{[[0.5, 'Студия'], [1, '1'], [2, '2'], [3, '3'], [4, '4+']].map(([v, l]) => <button key={l} className={`chip ${f.rooms === v ? 'on' : ''}`} aria-pressed={f.rooms === v} onClick={() => set({ rooms: v as number })}>{l}</button>)}</div>{e('rooms') && <em>{e('rooms')}</em>}</div>
            <Field label="Площадь, м²" err={e('m2')}><input inputMode="decimal" value={f.m2} onBlur={() => touch('m2')} onChange={(x) => set({ m2: size(x.target.value) })} /></Field>
            <div className="two"><Field label="Этаж" err={e('floor')}><input inputMode="numeric" value={f.floor} onBlur={() => touch('floor')} onChange={(x) => set({ floor: x.target.value.replace(/\D/g, '').slice(0, 2) })} /></Field><Field label="Этажей в доме"><input inputMode="numeric" value={f.total_floors} onBlur={() => touch('floor')} onChange={(x) => set({ total_floors: x.target.value.replace(/\D/g, '').slice(0, 2) })} /></Field></div>
            <div className="field"><span>Мебель</span><Seg value={f.furnished} set={(furnished) => set({ furnished })} items={[['yes', 'Есть'], ['semi', 'Частично'], ['no', 'Нет']]} /></div></>}
          {step === 2 && <div className="cardb">{AMEN.map((a) => <Switch key={a.id} on={f[a.id]} set={(v) => set({ [a.id]: v } as any)} label={a.name} />)}</div>}
          {step === 3 && <>
            <p className="soft">Первое фото станет обложкой. Снимайте днём и горизонтально, так квартиру выберут быстрее.</p>
            <div className="ups">
              {f.photos.map((u, i) => <div key={u} className="up"><Photo src={u} />{i === 0 ? <b>Обложка</b> : <button className="up-s" aria-label="Сделать обложкой" onClick={() => set({ photos: [u, ...f.photos.filter((x) => x !== u)] })}><IconStar size={17} /></button>}<button className="up-x" aria-label="Удалить фото" onClick={() => set({ photos: f.photos.filter((x) => x !== u) })}><IconX size={17} /></button></div>)}
              {ups.map((u) => <div key={u.key} className={`up ${u.bad ? 'bad' : ''}`}><img src={u.url} alt="" />{u.bad ? <button className="up-r" onClick={() => start(u.file, u.key)}><IconAlertTriangle size={22} />{u.bad}<u>Повторить</u></button> : <span className="up-p"><i style={{ width: `${u.p * 100}%` }} />{Math.round(u.p * 100)}%</span>}<button className="up-x" aria-label="Убрать" onClick={() => setUps((x) => x.filter((y) => y.key !== u.key))}><IconX size={17} /></button></div>)}
              {f.photos.length + ups.length < 20 && <label className="up add"><IconCameraPlus size={30} />Добавить<input type="file" accept="image/*" multiple hidden onChange={(x) => { [...(x.target.files || [])].slice(0, 20 - f.photos.length - ups.length).forEach((y) => start(y)); x.target.value = ''; touch('photos') }} /></label>}
            </div>
            {lost && <p className="error" role="alert">Часть фото больше не хранится. Добавьте их заново</p>}
            {!loading && !lost && e('photos') && <p className="error" role="alert">{E.photos}</p>}</>}
          {step === 4 && <>
            <div className={f.deal === 'rent' ? 'two' : ''}><Field label={f.deal === 'rent' ? 'Цена в месяц, €' : 'Цена, €'} err={e('price')}><input inputMode="numeric" value={p ? num(p) : ''} onBlur={() => touch('price')} onChange={(x) => set({ price: x.target.value.replace(/\D/g, '').slice(0, 8) })} /></Field>
              {f.deal === 'rent' && <Field label="Залог, €"><input inputMode="numeric" value={n(f.deposit) ? num(n(f.deposit)!) : ''} onChange={(x) => set({ deposit: x.target.value.replace(/\D/g, '').slice(0, 6) })} placeholder="нет" /></Field>}</div>
            <Field label="Описание" err={e('description')} hint={`${f.description.trim().length} из 5000. Расскажите о доме, районе и условиях`}><textarea rows={8} maxLength={5000} value={f.description} onBlur={() => touch('description')} onChange={(x) => set({ description: x.target.value })} /></Field></>}
          {step === 5 && <>
            <Field label="Телефон" err={e('contacts')}><input type="tel" value={f.phone} placeholder="+381" onBlur={() => touch('contacts')} onChange={(x) => set({ phone: x.target.value.slice(0, 32) })} /></Field>
            <Field label="Telegram" hint="Необязательно, если есть телефон"><input value={f.telegram} placeholder="@имя" onBlur={() => touch('contacts')} onChange={(x) => set({ telegram: x.target.value.slice(0, 64) })} /></Field>
            <div className="sum"><Photo src={f.photos[0]} /><span><b>{p ? num(p) : ''} €</b><small>{f.rooms === 0.5 ? 'Студия' : `Комнат: ${f.rooms}`}, {f.m2} м²</small><small>{f.address}</small></span></div>
            <p className="soft">Телефон увидят все посетители объявления. Отправляя, вы соглашаетесь с <Link to="/legal/rules">правилами размещения</Link>.</p></>}
        </motion.div>
      </AnimatePresence>
      <div className="foot">{step > 0 && <button className="btn sec" onClick={prev}>Назад</button>}
        {step < 5 ? <Btn disabled={!ok} onClick={() => { setSp({ step: String(step + 2) }) }}>Далее</Btn> : <Btn busy={busy} disabled={!ok} onClick={send}>Отправить на проверку</Btn>}</div>
    </main>
  )
}

function Address({ f, set, err, touch }: { f: F; set: (p: Partial<F>) => void; err: any; touch: () => void }) {
  const [list, setList] = useState<any[] | null>(null)
  const [area, setArea] = useState('')
  const [fail, setFail] = useState(false)
  const typed = useRef(false)
  useEffect(() => {
    if (!typed.current || f.address.trim().length < 3) { setList(null); return }
    const t = setTimeout(() => api(`/api/geo/search?city=${f.city}&q=${encodeURIComponent(f.address)}`).then((r) => { setList(r.items); setFail(false) }).catch(() => setFail(true)), 450)
    return () => clearTimeout(t)
  }, [f.address, f.city])
  useEffect(() => { if (f.lat != null) api(`/api/geo/district?city=${f.city}&lat=${f.lat}&lng=${f.lng}`).then((r) => setArea(r.district || '')).catch(() => {}); else setArea('') }, [f.lat, f.lng, f.city])
  return (
    <div className="addrf">
      <Field label="Адрес" err={err || (fail && 'Подсказки сейчас недоступны. Попробуйте ещё раз')} hint="Начните писать улицу, можно по-русски"><input value={f.address} autoComplete="off" onBlur={() => setTimeout(touch, 200)} onChange={(x) => { typed.current = true; set({ address: x.target.value, lat: null, lng: null }) }} /></Field>
      {list && <div className="sug">{list.length ? list.map((a, i) => <button key={i} onMouseDown={(x) => x.preventDefault()} onClick={() => { typed.current = false; setList(null); set({ address: a.label, lat: a.lat, lng: a.lng, exact: a.exact }) }}><IconMapPin size={19} /><span>{a.label}<small>{a.sub}</small></span></button>) : <p className="soft">Ничего не нашли. Попробуйте написать латиницей</p>}</div>}
      {area && <p className="okl"><IconMapPin size={18} />Район: {district(area)}</p>}
    </div>
  )
}
