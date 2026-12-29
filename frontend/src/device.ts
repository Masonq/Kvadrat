import { useEffect, useState } from 'react'
import { api } from './api'
import { readLS, writeLS } from './lib'

// ---- anonymous counters: a random id, no name and no address
const once = new Set<string>()
function who() {
  let w = readLS('kvart_who', '')
  if (!w) { w = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join(''); writeLS('kvart_who', w) }
  return w
}
export function hit(kind: 'open' | 'search' | 'view' | 'contact', id: number | string = 0) {
  const k = `${kind}${id}`
  if (once.has(k)) return
  once.add(k)
  api('/api/hit', { body: { who: who(), kind } }).catch(() => {})
}

// ---- two layouts: the desktop one starts at 900 px
const WIDE = matchMedia('(min-width:900px)')
export const isWide = () => WIDE.matches
export function useWide() {
  const [w, set] = useState(WIDE.matches)
  useEffect(() => { const f = () => set(WIDE.matches); WIDE.addEventListener('change', f); return () => WIDE.removeEventListener('change', f) }, [])
  return w
}
/** No flight, no pinned screens: the person asked for less motion or saves traffic. */
export const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches || !!(navigator as any).connection?.saveData

// ---- flats that were opened: the feed learns from them
export const viewed = () => readLS<number[]>('kvart_viewed', [])
export const markViewed = (id: number) => writeLS('kvart_viewed', [id, ...viewed().filter((x) => x !== id)].slice(0, 60))

// ---- install to the home screen
let ask: any = null
const wake = new Set<() => void>()
if (typeof window !== 'undefined') {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; wake.forEach((f) => f()) })
  addEventListener('appinstalled', () => { ask = null; writeLS('kvart_installed', true); wake.forEach((f) => f()) })
}
export const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export function useInstall() {
  const [, redraw] = useState(0)
  useEffect(() => { const f = () => redraw((x) => x + 1); wake.add(f); return () => { wake.delete(f) } }, [])
  return { can: !standalone() && (!!ask || isIOS()), ios: !ask && isIOS(), run: async () => { const a = ask; if (!a) return; ask = null; await a.prompt(); wake.forEach((f) => f()) } }
}

// ---- push notifications
export const pushState = () => (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window) ? (isIOS() && !standalone() ? 'install' : 'none') : Notification.permission === 'denied' ? 'denied' : 'ok') as 'install' | 'none' | 'denied' | 'ok'
const reg = () => Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, no) => setTimeout(() => no(new Error('sw')), 6000))])
export const pushSub = async () => (pushState() === 'ok' ? (await reg()).pushManager.getSubscription() : null)
const raw = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0))
export async function sendSub(sub: PushSubscription) {
  const j = sub.toJSON() as any
  await api('/api/push', { body: { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth } })
}
export async function pushOn() {
  if ((await Notification.requestPermission()) !== 'granted') return false
  const r = await reg()
  const { key } = await api('/api/push/key')
  await sendSub((await r.pushManager.getSubscription()) || (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw(key) })))
  return true
}
export async function pushOff() {
  const s = await pushSub().catch(() => null)
  if (!s) return
  await api('/api/push/off', { body: { endpoint: s.endpoint } }).catch(() => {})
  await s.unsubscribe().catch(() => {})
}
