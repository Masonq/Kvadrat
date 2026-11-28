/* Telegram WebApp bridge */
export interface TgWebApp {
  initData: string
  initDataUnsafe: { user?: { id: number; language_code?: string }; start_param?: string }
  ready: () => void
  expand: () => void
  setHeaderColor?: (c: string) => void
  setBackgroundColor?: (c: string) => void
  setBottomBarColor?: (c: string) => void
  disableVerticalSwipes?: () => void
  BackButton?: { show: () => void; hide: () => void; onClick: (f: () => void) => void; offClick: (f: () => void) => void }
  HapticFeedback?: { impactOccurred?: (s: string) => void; selectionChanged?: () => void }
  openLink?: (u: string) => void
  openTelegramLink?: (u: string) => void
  platform?: string
}

export const tg = (): TgWebApp | undefined => (window as any).Telegram?.WebApp

export const isTg = () => !!tg()?.initData

export function initTg() {
  const w = tg()
  if (!w || !w.initData) return
  document.documentElement.classList.add('in-tg')
  w.ready()
  w.expand()
  w.setHeaderColor?.('#0a0a0f')
  w.setBackgroundColor?.('#0a0a0f')
  w.setBottomBarColor?.('#0a0a0f')
  w.disableVerticalSwipes?.()
}

export function openExternal(url: string) {
  const w = tg()
  if (w?.initData) {
    if (url.startsWith('https://t.me/')) w.openTelegramLink?.(url)
    else w.openLink?.(url)
  } else window.open(url, '_blank', 'noopener')
}
