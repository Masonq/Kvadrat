import type { Card, Deal } from './api'
import { lang, locale } from './i18n'

export const num = (n: number) => Math.round(n).toLocaleString('ru-RU').replace(/,/g, ' ')
/** 4.5 → «4,5» everywhere but in English */
export const comma = (n: number | string) => (lang === 'en' ? String(n) : String(n).replace('.', ','))
/** 57.5 → «57,5» */
export const size = (m: number) => m.toLocaleString(locale(), { maximumFractionDigits: 1 })
// everything is stored in euro; dinars are only shown
export type Cur = 'eur' | 'rsd'
export const money = { cur: 'eur' as Cur, rate: 117.2 }
export const sign = () => (money.cur === 'rsd' ? 'дин' : '€')
export const toCur = (eur: number) => (money.cur === 'rsd' ? eur * money.rate : eur)
export const toEur = (v: number) => (money.cur === 'rsd' ? v / money.rate : v)
export const nice = (v: number) => (money.cur === 'eur' ? v : v >= 100000 ? Math.round(v / 1000) * 1000 : v >= 10000 ? Math.round(v / 100) * 100 : Math.round(v / 10) * 10)
export const sum = (eur: number) => `${num(nice(toCur(eur)))} ${sign()}`
/** A square metre: cents matter while the price is small. */
export const perM2 = (p: number) => (money.cur === 'eur' && p < 100 ? `${comma(Math.round(p * 10) / 10)} €` : sum(p))
export const price = (p: number | null) => (p == null ? 'Цена по запросу' : sum(p))
export const per = (d: Deal) => ({ rent: '/мес', daily: '/сутки', sale: '' })[d]
export const dealName = (d: Deal) => ({ rent: 'Аренда', daily: 'Посуточно', sale: 'Продажа' })[d]

export function plural(n: number, one: string, few: string, many: string) {
  if (lang === 'en') return n === 1 ? one : many
  const a = n % 100, b = n % 10
  return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many
}

// i18n-off
const DISTRICTS: Record<string, string> = {
  'Stari grad': 'Стари-Град', Vračar: 'Врачар', 'Savski venac': 'Савски-Венац', Palilula: 'Палилула', Zvezdara: 'Звездара', Voždovac: 'Вождовац',
  Čukarica: 'Чукарица', Rakovica: 'Раковица', 'Novi Beograd': 'Новый Белград', Zemun: 'Земун', Surčin: 'Сурчин', Grocka: 'Гроцка', Obrenovac: 'Обреновац',
  Lazarevac: 'Лазаревац', Mladenovac: 'Младеновац', Barajevo: 'Бараево', Sopot: 'Сопот', Dorćol: 'Дорчол', Savamala: 'Савамала', Centar: 'Центр', Liman: 'Лиман',
  Grbavica: 'Грбавица', 'Novo naselje': 'Ново-Населье', Detelinara: 'Детелинара', Telep: 'Телеп', Adice: 'Адице', Podbara: 'Подбара', Salajka: 'Салайка',
  Rotkvarija: 'Ротквария', Sajmište: 'Саймиште', Satelit: 'Сателит', Klisa: 'Клиса', Petrovaradin: 'Петроварадин', 'Sremska Kamenica': 'Сремска-Каменица',
  Veternik: 'Ветерник', Futog: 'Футог', 'Avijatičarsko naselje': 'Авиятичарско-Населье', Banatić: 'Банатич',
}
// i18n-on
export const district = (d?: string | null) => (d ? (lang === 'ru' && DISTRICTS[d]) || d : '')
export const cityName = (c: string) => (c === 'novi-sad' ? 'Нови-Сад' : 'Белград')

const SOBAN: Record<number, string> = { 1: 'Jednosoban', 1.5: 'Jednoiposoban', 2: 'Dvosoban', 2.5: 'Dvoiposoban', 3: 'Trosoban', 3.5: 'Troiposoban', 4: 'Četvorosoban', 4.5: 'Četvoroiposoban' }
export function roomsName(r: number | null) {
  if (r == null) return 'Квартира'
  if (r <= 0.5) return 'Студия'
  if (lang === 'sr') return `${SOBAN[r] || 'Višesoban'} stan`
  return `${r >= 5 ? '5+' : comma(r)}-комнатная квартира`
}
/** For a card too narrow for the whole word. */
export const tinyTitle = (r: number | null) => (r == null ? 'Квартира' : r <= 0.5 ? 'Студия' : `${comma(r)}-комн.`)
export const shortTitle = (c: Pick<Card, 'rooms' | 'm2'>) =>
  (c.rooms == null ? 'Квартира' : c.rooms <= 0.5 ? 'Студия' : lang === 'sr' ? SOBAN[c.rooms] || 'Višesoban' : c.rooms % 1 ? `${comma(c.rooms)}-комн.` : `${c.rooms}-комнатная`) + (c.m2 ? `, ${size(c.m2)} м²` : '')
/** People look for «Дорчол», not for its municipality; areas we have no Russian name for stay out. */
export const near = (c: Pick<Card, 'district' | 'area'>) => {
  const a = c.area?.split('(')[0].trim() || ''
  if (lang !== 'ru') return a || district(c.district)
  return DISTRICTS[a] || (a.startsWith('Dorćol') ? DISTRICTS['Dorćol'] : '') || district(c.district)
}
/** «2-комн., 57 м² · 3 этаж» */
export const roomsSize = (c: Pick<Card, 'rooms' | 'm2'>) => [tinyTitle(c.rooms), c.m2 && `${size(c.m2)} м²`].filter(Boolean).join(', ')
export const line = (c: Pick<Card, 'rooms' | 'm2' | 'floor'>) =>
  [roomsSize(c), c.floor != null && (c.floor <= 0 ? 'нижний этаж' : `${c.floor} этаж`)].filter(Boolean).join(' · ')
/** «Врачар, Његошева»: the district and the street, when it is known. */
export const spot = (c: Pick<Card, 'district' | 'area' | 'city' | 'address'>) => {
  const a = near(c), st = c.address?.split(',')[0].trim()
  return [a || cityName(c.city), st && st !== a && st !== c.area && st !== c.district ? st : ''].filter(Boolean).join(', ')
}
export const flats = (n: number) => `${num(n)} ${plural(n, 'квартира', 'квартиры', 'квартир')}`
export const PICS: Record<string, string> = { 'Stari grad': 'a_stari', Vračar: 'a_vracar', 'Savski venac': 'a_savski', 'Novi Beograd': 'a_nbg', Zemun: 'a_zemun', Zvezdara: 'a_zvezd' }
export const place = (c: Pick<Card, 'district' | 'area' | 'city'>) => [near(c), cityName(c.city)].filter(Boolean).join(', ')

export function ago(iso?: string | null) {
  if (!iso) return ''
  const m = Math.max(0, (Date.now() - +new Date(iso)) / 60000)
  if (m < 2) return 'только что'
  if (m < 60) return `${Math.round(m)} мин назад`
  if (m < 1440) return `${Math.round(m / 60)} ч назад`
  const d = Math.round(m / 1440)
  return d < 30 ? `${d} ${plural(d, 'день', 'дня', 'дней')} назад` : new Date(iso).toLocaleDateString(locale())
}
export function dayName(iso: string) {
  const d = new Date(iso), t = new Date()
  const diff = Math.round((+new Date(t.toDateString()) - +new Date(d.toDateString())) / 864e5)
  return diff === 0 ? 'Сегодня' : diff === 1 ? 'Вчера' : d.toLocaleDateString(locale(), { day: 'numeric', month: 'long' })
}
export const time = (iso: string) => new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })

export const NET = 'Не удалось загрузить данные. Проверьте интернет и попробуйте снова'
export function errText(e: unknown) {
  const x = e as { status?: number; message?: string }
  if (x.message?.startsWith('say:')) return x.message.slice(4)      // the server explains it better
  if (x.status === 0) return 'Нет сети. Проверьте интернет и попробуйте снова'
  const M: Record<string, string> = {
    email: 'Проверьте адрес почты', name: 'Напишите, как вас зовут', password: 'Пароль: минимум 8 символов', exists: 'Эта почта уже зарегистрирована. Попробуйте войти',
    wrong: 'Неверная почта или пароль', banned: 'Аккаунт заблокирован', agree: 'Нужно согласие с условиями', limit: 'Вы достигли лимита активных объявлений',
    'too often': 'Слишком много попыток. Подождите несколько минут', photos: 'Добавьте минимум 3 фотографии', 'photos gone': 'Часть фото больше не хранится. Добавьте их заново', price: 'Укажите цену', m2: 'Площадь должна быть больше 10 м²',
    description: 'Описание слишком короткое (минимум 50 символов)', contacts: 'Укажите телефон или Telegram', location: 'Выберите адрес в Белграде или Нови-Саде',
    'not an image': 'Это не фотография', 'too small': 'Фото слишком маленькое', 'too big': 'Фото больше 20 МБ', wait: 'Поднимать можно раз в сутки',
    provider: 'Отвечать на заявки могут только мастера с проверенной анкетой', self: 'Это ваше объявление', blocked: 'Переписка закрыта', code: 'Код не подошёл', reason: 'Выберите причину',
    fields: 'Заполните все поля', review: 'Отзыв можно оставить после переписки с мастером', auth: 'Сессия истекла. Войдите снова',
    link: 'Ссылка устарела. Запросите новое письмо', mail: 'Письма пока не отправляются. Напишите нам через Telegram', tg_used: 'Этот Telegram уже занят другим аккаунтом Kvart',
    have_card: 'У вас уже есть анкета в этом разделе', stars: 'Telegram сейчас не отвечает. Попробуйте позже',
  }
  return M[x.message || ''] || 'Что-то пошло не так. Попробуйте ещё раз'
}

export const CATS = [
  { id: 'cleaning', name: 'Уборка', text: 'Регулярная и генеральная' },
  { id: 'plumber', name: 'Сантехник', text: 'Протечки, монтаж и засоры' },
  { id: 'electrician', name: 'Электрик', text: 'Проводка, свет и розетки' },
  { id: 'carpenter', name: 'Плотник', text: 'Мебель, сборка и ремонт' },
  { id: 'painter', name: 'Маляр', text: 'Покраска стен и отделка' },
  { id: 'ac', name: 'Кондиционер', text: 'Чистка, заправка и ремонт' },
  { id: 'moving', name: 'Переезд', text: 'Перевезти вещи и мебель' },
  { id: 'handyman', name: 'Мастер на час', text: 'Мелкие дела по дому' },
] as const
export const catName = (id: string) => CATS.find((c) => c.id === id)?.name || 'Другое'

export const AMEN = [
  { id: 'terrace', name: 'Балкон' },
  { id: 'elevator', name: 'Лифт' },
  { id: 'parking', name: 'Парковка' },
  { id: 'ac', name: 'Кондиционер' },
  { id: 'pets', name: 'Можно с питомцем' },
] as const

export const readLS = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d } catch { return d } }
export const writeLS = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* */ } }

// i18n-off
const SPOTS: [Record<string, string>, number, number][] = [
  [{ ru: 'храм Святого Саввы', sr: 'Hram Svetog Save', en: 'Temple of Saint Sava' }, 44.79804, 20.46919], [{ ru: 'Калемегдан', sr: 'Kalemegdan', en: 'Kalemegdan' }, 44.82307, 20.44968],
  [{ ru: 'площадь Славия', sr: 'Slavija', en: 'Slavija Square' }, 44.80264, 20.46633], [{ ru: 'площадь Республики', sr: 'Trg republike', en: 'Republic Square' }, 44.81618, 20.46009],
]
// i18n-on
/** Minutes on foot to the places everybody knows, only when the house is known and they are near. */
export function walk(c: Pick<Card, 'lat' | 'lng' | 'geo_exact'>) {
  if (!c.geo_exact || c.lat == null || c.lng == null) return []
  return SPOTS.map(([n, a, b]) => ({ name: n[lang], min: Math.max(1, Math.round((Math.hypot((c.lat! - a) * 111132, (c.lng! - b) * 78973.6) * 1.3) / 80)) })).filter((x) => x.min <= 25).sort((a, b) => a.min - b.min).slice(0, 2)
}
