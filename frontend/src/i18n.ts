export type Lang = 'ru' | 'sr' | 'en'
export const LANGS: [Lang, string, string][] = [['ru', 'Русский', 'РУС'], ['sr', 'Srpski', 'SRP'], ['en', 'English', 'ENG']]
const good = (l: unknown): l is Lang => l === 'ru' || l === 'sr' || l === 'en'

let dict: Record<string, string> = {}
export let lang: Lang = 'ru'
export const locale = () => ({ ru: 'ru-RU', sr: 'sr-Latn-RS', en: 'en-GB' })[lang]

/** The Russian text is the key; {0}, {1} are gaps. One word with two meanings: «Снять||жильё», the tail is never shown. */
export function t(s: string, ...a: unknown[]): string {
  let r = s
  if (lang !== 'ru') { const m = s.match(/^([ \n]*)([\s\S]*?)([ \n]*)$/)!; r = m[1] + (dict[m[2]] ?? m[2]) + m[3] }
  r = r.replace(/\|\|.*$/, '')
  return a.length ? r.replace(/\{(\d)\}/g, (_, i) => String(a[+i] ?? '')) : r
}

/** Runs before the app: texts outside components are read once, when their file loads. */
export async function start() {
  const q = new URLSearchParams(location.search).get('lang')
  let l: unknown = q
  try { if (good(q)) localStorage.setItem('kvart_lang', JSON.stringify(q)); else l = JSON.parse(localStorage.getItem('kvart_lang') || 'null') } catch { /* private mode */ }
  if (good(l) && l !== 'ru') {
    try { dict = (l === 'sr' ? await import('./lang/sr.json') : await import('./lang/en.json')).default as Record<string, string>; lang = l } catch { /* offline: Russian */ }
  }
  document.documentElement.lang = lang === 'sr' ? 'sr-Latn' : lang
}
export function setLang(l: Lang) {
  try { localStorage.setItem('kvart_lang', JSON.stringify(l)) } catch { /* */ }
  const u = new URL(location.href)
  u.searchParams.delete('lang')
  if (u.href === location.href) location.reload(); else location.replace(u.href)
}
