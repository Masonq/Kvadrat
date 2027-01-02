// A page left open (a tab, or the app on a phone's home screen) keeps running the code it started with.
// When the person comes back to it, ask the server which build is live and, if it changed, load it.
const CALM = /^\/($|search|map|l\/|favorites|articles|notices|services$)/   // pages for looking; on forms, chats and the admin something may be half-written
let stale = '', last = Date.now(), from = location.pathname

const typed = () => [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type=checkbox]):not([type=radio]):not([type=range]),textarea')].some((x) => x.value.trim())
const load = () => {
  // once per build: if the old page comes back anyway, do not go round in circles
  try { if (sessionStorage.kvart_build === stale) return; sessionStorage.kvart_build = stale } catch { return }
  location.reload()
}
async function check() {
  if (document.visibilityState !== 'visible' || Date.now() - last < 30_000) return
  last = Date.now()
  try {
    const r = await fetch('/', { cache: 'no-store' })
    const files = r.ok ? (await r.text()).match(/\/assets\/[^"]+\.(?:js|css)/g) : null
    if (!files || files.every((f) => document.querySelector(`[src="${f}"],[href="${f}"]`))) return
    stale = files.join()
    if (CALM.test(location.pathname) && !typed()) load()
  } catch { /* offline */ }
}
export function keepFresh() {
  document.addEventListener('visibilitychange', check)
  addEventListener('pageshow', (e) => { if (e.persisted) check() })
  setInterval(check, 10 * 60_000)
}
/** Called on every move between pages: the moment when a new build disturbs nobody. */
export function moved(path: string) { if (path !== from) { from = path; if (stale && CALM.test(path)) load() } }
