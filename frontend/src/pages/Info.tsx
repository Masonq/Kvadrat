import { EASE } from '../Sheet'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { IconCertificate, IconChevronRight, IconCircleCheck, IconFileText, IconMap2, IconReceipt2, IconShieldCheck, IconTool, IconVocabulary } from '@tabler/icons-react'
import { api } from '../api'
import { LANGS, lang, setLang } from '../i18n'
import { readLS, writeLS } from '../lib'
import { useLock } from '../lock'
import { Logo } from '../Logo'
import { Empty, Failed, Top, useLoad, useTitle } from '../ui'

const AI: Record<string, typeof IconFileText> = { 'beli-karton': IconCertificate, 'safe-rent': IconShieldCheck, bills: IconReceipt2, words: IconVocabulary }
export const ARTICLE_ICONS = (slug: string) => AI[slug] || IconFileText
export function Articles() {
  useTitle('Полезно знать')
  const { d, err, reload } = useLoad<{ items: any[] }>(() => api(`/api/articles?lang=${lang}`), [])
  return (
    <main className="page narrow"><Top title="Полезно знать" back /><p className="mut lead-t">Коротко о том, что понадобится в первый месяц в Белграде.</p><div className="ls big-ls">
      {err ? <Failed retry={reload} /> : d?.items.map((a) => { const I = ARTICLE_ICONS(a.slug); return <Link key={a.slug} to={`/articles/${a.slug}`}><I size={26} stroke={1.5} /><span>{a.title}<small>{a.lead}</small></span><IconChevronRight size={20} /></Link> })}</div>
    </main>
  )
}
export function Article() {
  const { slug } = useParams()
  const { d, err, reload } = useLoad<any>(() => api(`/api/articles/${slug}?lang=${lang}`), [slug])
  useTitle(d?.title || '')
  return (
    <main className="page narrow article"><Top title="" back="/articles" />
      {err ? ((err as any).status === 404 ? <Empty icon={IconFileText} title="Статья не найдена" /> : <Failed retry={reload} />) : d && <><h1>{d.title}</h1>{d.body.map(([k, v]: any, i: number) => (k === 'h' ? <h2 key={i}>{v}</h2> : k === 'li' ? <ul key={i}>{v.map((x: string) => <li key={x}>{x}</li>)}</ul> : <p key={i} className={k === 'note' ? 'tip' : ''}>{v}</p>))}</>}
    </main>
  )
}

// «# » starts a heading. The owner's name and address come from the admin
const DOC: Record<string, { t: string; b: string[] }> = {
  privacy: { t: 'Политика конфиденциальности', b: [
    'Здесь написано, какие данные получает Kvart, зачем они нужны и как их удалить. Мы следуем Закону Республики Сербия о защите данных о личности.',
    '# Что мы храним',
    'Аккаунт: имя, почта или аккаунт Telegram, фото профиля и телефон, если вы их указали. Пароль хранится только в виде отпечатка, прочитать его не можем даже мы.',
    'То, что вы создаёте: объявления, фото, анкеты мастеров, заявки, отзывы, сообщения, избранное и сохранённые поиски.',
    'Посещения считаем по случайному номеру браузера. С именем и почтой он не связан. Просмотренные квартиры, язык и валюта хранятся только в вашем браузере.',
    '# Зачем',
    'Чтобы показывать объявления, передавать сообщения, присылать уведомления, которые вы включили, защищать сайт от обмана и понимать, какие разделы полезны. Рекламных профилей мы не составляем и данные не продаём.',
    '# Кто их видит',
    'Телефон и Telegram из объявления или анкеты видят все посетители. Телефон из настроек без объявления не виден никому. Переписку видят её участники.',
    'Модератор видит объявления, анкеты, жалобы и имя автора. Сообщения он не читает.',
    '# Кому передаём',
    'Хостинг и хранилище резервных копий держат сайт и базу. Служба почты доставляет письма для восстановления пароля. Telegram доставляет сообщения бота, если вы его подключили. Служба вашего браузера доставляет уведомления.',
    'Перевод и помощь с текстом делает внешний сервис: ему передаётся только текст объявления. Адреса ищем через OpenStreetMap, туда уходит только адрес.',
    'Если этого требует закон, мы обязаны ответить на запрос государственного органа.',
    '# Сколько храним',
    'Данные аккаунта живут, пока жив аккаунт. После удаления они исчезают с сайта сразу, а из резервных копий в течение двух месяцев.',
    '# Ваши права',
    'Вы можете узнать, что мы о вас храним, исправить это, получить копию, удалить или запретить обработку. Аккаунт удаляется в настройках. Если мы не помогли, можно пожаловаться уполномоченному по защите данных: poverenik.rs.',
    'Kvart предназначен для людей от 15 лет. Если вы младше, пользуйтесь им вместе с родителями.'] },
  terms: { t: 'Пользовательское соглашение', b: [
    'Пользуясь Kvart, вы соглашаетесь с этими условиями. Если они вам не подходят, не пользуйтесь сайтом.',
    '# Что такое Kvart',
    'Kvart помогает найти жильё и мастеров. Мы не хозяева квартир, не агентство недвижимости и не сторона договора между вами. Цену, залог и условия вы обсуждаете сами.',
    'Поиск, размещение объявлений, анкеты мастеров и переписка бесплатны.',
    '# Объявления с других сайтов',
    'Часть объявлений собрана с других сайтов и из открытых каналов Telegram. На них указан источник и есть ссылка на него. Мы не проверяем такие объявления: они могут устареть или содержать ошибку. Если вы автор и хотите убрать своё объявление, нажмите «Пожаловаться» на его странице.',
    '# Отметка «Проверено»',
    'Она значит, что модератор посмотрел объявление перед публикацией. Она не заменяет просмотр квартиры, проверку документов и договор.',
    'Сравнение цены с районом и перевод описаний делает программа. Это подсказка, а не оценка специалиста.',
    '# Что нельзя',
    'Обманывать, выдавать себя за другого, публиковать чужие фото и телефоны, рассылать рекламу, оскорблять людей, собирать данные сайта программами и мешать его работе. За это объявление снимается, а аккаунт блокируется.',
    '# Ваши материалы',
    'Фото и тексты остаются вашими. Размещая их, вы разрешаете показывать их на Kvart и в ссылках на объявление, пока оно опубликовано.',
    '# Платное продвижение',
    'Объявление можно поднять или выделить за звёзды Telegram. Цену и срок вы видите до оплаты. Продвинутые объявления отмечены словом «Реклама». Если продвижение не включилось или мы сняли объявление по своей ошибке, мы вернём звёзды: напишите боту команду /paysupport.',
    '# Ответственность',
    'Мы стараемся, чтобы сайт работал без перерывов, но не можем этого обещать. Мы не отвечаем за действия других пользователей и за сделки между ними. Не отправляйте деньги до просмотра.',
    '# Изменения и право',
    'О важных изменениях условий сообщим на сайте. Соглашение подчиняется праву Республики Сербия. Права потребителей, которые даёт закон, оно не ограничивает.'] },
  rules: { t: 'Правила размещения', b: [
    'Размещайте только реальные квартиры, которые свободны сейчас.',
    'Нужно минимум 3 собственных фотографии. Чужие фото и фото с водяными знаками других сайтов не проходят проверку.',
    'Указывайте полную цену и настоящий адрес. Если есть комиссия или обязательная доплата, напишите об этом в описании.',
    'Агент пишет, что он агент. Выдавать себя за хозяина нельзя.',
    'Одна квартира: одно объявление. Дубли мы убираем.',
    'Нельзя отказывать людям из-за национальности, религии, пола или другой личной особенности.',
    'Одновременно можно держать до 5 активных объявлений. Каждое живёт 30 дней, потом его можно продлить.',
    'Проверка обычно занимает до 24 часов. Если объявление отклонили, причина придёт в уведомлении. Исправьте его и отправьте снова.'] },
}
export function Legal() {
  const d = DOC[useParams().slug || ''] || DOC.terms
  useTitle(d.t)
  const { d: who } = useLoad<{ name: string; email: string }>(() => api('/api/legal'), [])
  return (
    <main className="page narrow article"><Top title="" back /><h1>{d.t}</h1>{d.b.map((p) => (p.startsWith('# ') ? <h2 key={p}>{p.slice(2)}</h2> : <p key={p}>{p}</p>))}
      {who && (who.name || who.email) && <><h2>Контакты</h2><p>{who.name && `Сайт ведёт ${who.name}. `}{who.email && <>Вопросы и запросы о данных: <a href={`mailto:${who.email}`}>{who.email}</a></>}</p></>}
      <p className="soft">Обновлено 24.12.2026</p></main>
  )
}

const SL = [
  { a: IconMap2, t: 'Ваш дом в Белграде', x: 'Квартиры со всего города в одном месте и на русском языке.' },
  { a: IconCircleCheck, t: 'Проверяем объявления', x: 'Отметка «Проверено» значит, что объявление посмотрел модератор.' },
  { a: IconTool, t: 'И поможем по дому', x: 'Уборка, ремонт, переезд: мастера, которые вас поймут.' },
]
export function Onboarding() {
  const [i, setI] = useState(() => (readLS('kvart_seen', false) || location.pathname !== '/' ? -1 : 0))
  const end = () => { writeLS('kvart_seen', true); setI(-1) }
  const s = SL[i]
  useLock(!!s)
  return (
    <AnimatePresence>{s && (
      <motion.div className="onb" role="dialog" aria-modal aria-label="Знакомство" exit={{ opacity: 0 }}>
        <div className="onb-h"><Logo h={36} /><div className="seg langs" role="group" aria-label="Язык">{LANGS.map(([l, n, s]) => <button key={l} aria-pressed={l === lang} aria-label={n} onClick={() => l !== lang && setLang(l)}>{s}</button>)}</div><button className="linkb" onClick={end}>Пропустить</button></div>
        <AnimatePresence mode="wait"><motion.div key={i} className="onb-s" initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -60 }} transition={{ duration: 0.3, ease: EASE }} drag="x" dragConstraints={{ left: 0, right: 0 }} onDragEnd={(_, d) => { if (d.offset.x < -60) i < 2 ? setI(i + 1) : end(); if (d.offset.x > 60 && i > 0) setI(i - 1) }}>
          <s.a size={64} stroke={1.2} /><h1>{s.t}</h1><p>{s.x}</p></motion.div></AnimatePresence>
        <div className="onb-d">{SL.map((_, n) => <i key={n} className={n === i ? 'on' : ''} />)}</div>
        <button className="btn pri" onClick={() => (i < 2 ? setI(i + 1) : end())}>{i < 2 ? 'Далее' : 'Начать'}</button>
      </motion.div>)}</AnimatePresence>
  )
}
