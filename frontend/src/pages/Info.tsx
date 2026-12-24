import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { api } from '../api'
import { readLS, writeLS } from '../lib'
import { Art, Empty, Failed, Top, useLoad, useTitle } from '../ui'

export function Articles() {
  useTitle('Полезно знать')
  const { d, err, reload } = useLoad<{ items: any[] }>(() => api('/api/articles'), [])
  return (
    <main className="page narrow"><Top title="Полезно знать" back /><div className="bookh"><Art n="h_book" /></div>
      {err ? <Failed retry={reload} /> : d?.items.map((a, i) => <motion.div key={a.slug} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}><Link to={`/articles/${a.slug}`} className="note"><Art n={a.icon} w={50} /><span><b>{a.title}</b><small>{a.lead}</small></span></Link></motion.div>)}
    </main>
  )
}
export function Article() {
  const { slug } = useParams()
  const { d, err, reload } = useLoad<any>(() => api(`/api/articles/${slug}`), [slug])
  useTitle(d?.title || '')
  return (
    <main className="page narrow article"><Top title="" back="/articles" />
      {err ? ((err as any).status === 404 ? <Empty art="h_book" title="Статья не найдена" /> : <Failed retry={reload} />) : d && <><h1>{d.title}</h1>{d.body.map(([k, v]: any, i: number) => (k === 'h' ? <h2 key={i}>{v}</h2> : k === 'li' ? <ul key={i}>{v.map((x: string) => <li key={x}>{x}</li>)}</ul> : <p key={i} className={k === 'note' ? 'tip' : ''}>{v}</p>))}</>}
    </main>
  )
}

const DOC: Record<string, { t: string; b: string[] }> = {
  privacy: { t: 'Политика конфиденциальности', b: ['Это краткая версия. Полный документ готовит юрист.', 'Мы храним: имя, почту или аккаунт Telegram, телефон (если вы его указали), ваши объявления, фото, сообщения, избранное и сохранённые поиски.', 'Телефон из объявления видят все посетители сайта. Телефон из настроек без объявления не показывается никому.', 'Пароль хранится только в зашифрованном виде: прочитать его не можем даже мы.', 'Переписку видят только её участники.', 'Мы считаем посещения по случайному номеру браузера. С именем и почтой он не связан. Просмотренные квартиры хранятся в вашем браузере и нужны, чтобы подбирать ленту.', 'Мы не продаём данные. Адрес на карте берётся из OpenStreetMap, а перевод и помощь с текстом делает сервис ИИ: ему передаётся только текст объявления.', 'Удалить аккаунт и данные можно в настройках в любой момент.'] },
  terms: { t: 'Пользовательское соглашение', b: ['Это краткая версия. Полный документ готовит юрист.', 'Kvart помогает найти жильё и мастеров. Мы не хозяева квартир, не агентство и не сторона договора между вами.', 'Часть объявлений собрана с других сайтов и из открытых каналов Telegram. На них указан источник, и мы их не проверяем.', 'Отметка «Проверено» означает, что модератор посмотрел объявление перед публикацией. Она не заменяет просмотр квартиры и договор.', 'Не отправляйте деньги до просмотра. Если что-то выглядит подозрительно, нажмите «Пожаловаться».', 'За обман, спам и оскорбления аккаунт блокируется.'] },
  rules: { t: 'Правила размещения', b: ['Размещайте только реальные квартиры, которые свободны сейчас.', 'Нужно минимум 3 собственных фотографии. Чужие фото и фото с водяными знаками других сайтов не проходят проверку.', 'Указывайте полную цену и настоящий адрес.', 'Одна квартира: одно объявление. Дубли мы убираем.', 'Нельзя отказывать людям из-за национальности, религии, пола или другой личной особенности.', 'Одновременно можно держать до 5 активных объявлений. Каждое живёт 30 дней, потом его можно продлить.', 'Проверка обычно занимает до 24 часов.'] },
}
export function Legal() {
  const d = DOC[useParams().slug || ''] || DOC.terms
  useTitle(d.t)
  return <main className="page narrow article"><Top title="" back /><h1>{d.t}</h1>{d.b.map((p) => <p key={p}>{p}</p>)}</main>
}

const SL = [
  { a: 'h_house', t: 'Найдём уютный дом', x: 'Квартиры со всего города в одном месте и на русском языке.' },
  { a: 'f_ok', t: 'Проверяем объявления', x: 'Отметка «Проверено» значит, что объявление посмотрел модератор.' },
  { a: 's_bunny', t: 'И поможем по дому', x: 'Уборка, ремонт, переезд: мастера, которые вас поймут.' },
]
export function Onboarding() {
  const [i, setI] = useState(() => (readLS('kvart_seen', false) || location.pathname !== '/' ? -1 : 0))
  const end = () => { writeLS('kvart_seen', true); setI(-1) }
  const s = SL[i]
  return (
    <AnimatePresence>{s && (
      <motion.div className="onb" role="dialog" aria-modal aria-label="Знакомство" exit={{ opacity: 0 }}>
        <button className="linkb" onClick={end}>Пропустить</button>
        <AnimatePresence mode="wait"><motion.div key={i} className="onb-s" initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -60 }} transition={{ duration: 0.22 }} drag="x" dragConstraints={{ left: 0, right: 0 }} onDragEnd={(_, d) => { if (d.offset.x < -60) i < 2 ? setI(i + 1) : end(); if (d.offset.x > 60 && i > 0) setI(i - 1) }}>
          <Art n={s.a} className="sway" /><h1>{s.t}</h1><p>{s.x}</p></motion.div></AnimatePresence>
        <div className="onb-d">{SL.map((_, n) => <i key={n} className={n === i ? 'on' : ''} />)}</div>
        <button className="btn peach" onClick={() => (i < 2 ? setI(i + 1) : end())}>{i < 2 ? 'Дальше' : 'Начать'}</button>
      </motion.div>)}</AnimatePresence>
  )
}
