import type { Card, Deal } from './api'

export const num = (n: number) => Math.round(n).toLocaleString('ru-RU').replace(/,/g, ' ')
/** 57.5 → «57,5» */
export const size = (m: number) => m.toLocaleString('ru-RU', { maximumFractionDigits: 1 })
// everything is stored in euro; dinars are only shown
export type Cur = 'eur' | 'rsd'
export const money = { cur: 'eur' as Cur, rate: 117.2 }
export const sign = () => (money.cur === 'rsd' ? 'дин' : '€')
export const toCur = (eur: number) => (money.cur === 'rsd' ? eur * money.rate : eur)
export const toEur = (v: number) => (money.cur === 'rsd' ? v / money.rate : v)
const nice = (v: number) => (money.cur === 'eur' ? v : v >= 100000 ? Math.round(v / 1000) * 1000 : v >= 10000 ? Math.round(v / 100) * 100 : Math.round(v / 10) * 10)
export const sum = (eur: number) => `${num(nice(toCur(eur)))} ${sign()}`
export const price = (p: number | null) => (p == null ? 'Цена по запросу' : sum(p))
export const per = (d: Deal) => ({ rent: '/мес', daily: '/сутки', sale: '' })[d]
export const dealName = (d: Deal) => ({ rent: 'Аренда', daily: 'Посуточно', sale: 'Продажа' })[d]

export function plural(n: number, one: string, few: string, many: string) {
  const a = n % 100, b = n % 10
  return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many
}

const DISTRICTS: Record<string, string> = {
  'Stari grad': 'Стари-Град', Vračar: 'Врачар', 'Savski venac': 'Савски-Венац', Palilula: 'Палилула', Zvezdara: 'Звездара', Voždovac: 'Вождовац',
  Čukarica: 'Чукарица', Rakovica: 'Раковица', 'Novi Beograd': 'Новый Белград', Zemun: 'Земун', Surčin: 'Сурчин', Grocka: 'Гроцка', Obrenovac: 'Обреновац',
  Lazarevac: 'Лазаревац', Mladenovac: 'Младеновац', Barajevo: 'Бараево', Sopot: 'Сопот', Dorćol: 'Дорчол', Savamala: 'Савамала', Centar: 'Центр', Liman: 'Лиман',
  Grbavica: 'Грбавица', 'Novo naselje': 'Ново-Населье', Detelinara: 'Детелинара', Telep: 'Телеп', Adice: 'Адице', Podbara: 'Подбара', Salajka: 'Салайка',
  Rotkvarija: 'Ротквария', Sajmište: 'Саймиште', Satelit: 'Сателит', Klisa: 'Клиса', Petrovaradin: 'Петроварадин', 'Sremska Kamenica': 'Сремска-Каменица',
  Veternik: 'Ветерник', Futog: 'Футог', 'Avijatičarsko naselje': 'Авиятичарско-Населье', Banatić: 'Банатич',
}
export const district = (d?: string | null) => (d ? DISTRICTS[d] || d : '')
export const cityName = (c: string) => (c === 'novi-sad' ? 'Нови-Сад' : 'Белград')

export function roomsName(r: number | null) {
  if (r == null) return 'Квартира'
  if (r <= 0.5) return 'Студия'
  return `${r >= 5 ? '5+' : String(r).replace('.', ',')}-комнатная квартира`
}
export const shortTitle = (c: Pick<Card, 'rooms' | 'm2'>) =>
  (c.rooms == null ? 'Квартира' : c.rooms <= 0.5 ? 'Студия' : `${String(c.rooms).replace('.', ',')}-${c.rooms % 1 ? 'комн.' : 'комнатная'}`) + (c.m2 ? `, ${size(c.m2)} м²` : '')
/** People look for «Дорчол», not for its municipality; areas we have no Russian name for stay out. */
export const near = (c: Pick<Card, 'district' | 'area'>) => {
  const a = c.area?.split('(')[0].trim() || ''
  return DISTRICTS[a] || (a.startsWith('Dorćol') ? DISTRICTS['Dorćol'] : '') || district(c.district)
}
export const place = (c: Pick<Card, 'district' | 'area' | 'city'>) => [near(c), cityName(c.city)].filter(Boolean).join(', ')

export function ago(iso?: string | null) {
  if (!iso) return ''
  const m = Math.max(0, (Date.now() - +new Date(iso)) / 60000)
  if (m < 2) return 'только что'
  if (m < 60) return `${Math.round(m)} мин назад`
  if (m < 1440) return `${Math.round(m / 60)} ч назад`
  const d = Math.round(m / 1440)
  return d < 30 ? `${d} ${plural(d, 'день', 'дня', 'дней')} назад` : new Date(iso).toLocaleDateString('ru-RU')
}
export function dayName(iso: string) {
  const d = new Date(iso), t = new Date()
  const diff = Math.round((+new Date(t.toDateString()) - +new Date(d.toDateString())) / 864e5)
  return diff === 0 ? 'Сегодня' : diff === 1 ? 'Вчера' : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
}
export const time = (iso: string) => new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })

export const NET = 'Не удалось загрузить данные. Проверьте интернет и попробуйте снова'
export function errText(e: unknown) {
  const x = e as { status?: number; message?: string }
  if (x.status === 0) return 'Нет сети. Проверьте интернет и попробуйте снова'
  const M: Record<string, string> = {
    email: 'Проверьте адрес почты', name: 'Напишите, как вас зовут', password: 'Пароль: минимум 8 символов', exists: 'Эта почта уже зарегистрирована. Попробуйте войти',
    wrong: 'Неверная почта или пароль', banned: 'Аккаунт заблокирован', agree: 'Нужно согласие с условиями', limit: 'Вы достигли лимита активных объявлений',
    'too often': 'Слишком много попыток. Подождите несколько минут', photos: 'Добавьте минимум 3 фотографии', price: 'Укажите цену', m2: 'Площадь должна быть больше 10 м²',
    description: 'Описание слишком короткое (минимум 50 символов)', contacts: 'Укажите телефон или Telegram', location: 'Выберите адрес в Белграде или Нови-Саде',
    'not an image': 'Это не фотография', 'too small': 'Фото слишком маленькое', 'too big': 'Фото больше 20 МБ', wait: 'Поднимать можно раз в сутки',
    provider: 'Отвечать на заявки могут только мастера с проверенной анкетой', self: 'Это ваше объявление', blocked: 'Переписка закрыта', code: 'Код не подошёл', reason: 'Выберите причину',
    fields: 'Заполните все поля', review: 'Отзыв можно оставить после переписки с мастером', auth: 'Сессия истекла. Войдите снова',
  }
  return M[x.message || ''] || 'Что-то пошло не так. Попробуйте ещё раз'
}

export const CATS = [
  { id: 'cleaning', name: 'Уборка', text: 'Регулярная и генеральная', art: 's_clean', tone: 'peach' },
  { id: 'plumber', name: 'Сантехник', text: 'Протечки, монтаж и засоры', art: 's_plumb', tone: 'mint' },
  { id: 'electrician', name: 'Электрик', text: 'Проводка, свет и розетки', art: 's_elec', tone: 'sand' },
  { id: 'carpenter', name: 'Плотник', text: 'Мебель, сборка и ремонт', art: 's_carp', tone: 'mint' },
  { id: 'painter', name: 'Маляр', text: 'Покраска стен и отделка', art: 's_paint', tone: 'peach' },
  { id: 'ac', name: 'Кондиционер', text: 'Чистка, заправка и ремонт', art: 's_ac', tone: 'mint' },
  { id: 'moving', name: 'Переезд', text: 'Перевезти вещи и мебель', art: 'h_us', tone: 'sand' },
  { id: 'handyman', name: 'Мастер на час', text: 'Мелкие дела по дому', art: 'h_re', tone: 'peach' },
] as const
export const catName = (id: string) => CATS.find((c) => c.id === id)?.name || 'Другое'

export const AMEN = [
  { id: 'terrace', name: 'Балкон', art: 'f_balc', tone: 'peach' },
  { id: 'elevator', name: 'Лифт', art: 'f_lift', tone: 'peach' },
  { id: 'parking', name: 'Парковка', art: 'f_park', tone: 'sand' },
  { id: 'ac', name: 'Кондиционер', art: '', tone: 'mint' },
  { id: 'pets', name: 'Можно с питомцем', art: '', tone: 'lilac' },
] as const

export const readLS = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d } catch { return d } }
export const writeLS = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* */ } }
