import { DEFAULT_MINIAPP_BOT_ID } from './api'

export interface TelegramWebAppLike {
  initData?: string
  initDataUnsafe?: {
    user?: {
      id?: number
      first_name?: string
      last_name?: string
      username?: string
    }
  }
  platform?: string
  ready?: () => void
  expand?: () => void
  close?: () => void
  setHeaderColor?: (color: string) => void
  setBackgroundColor?: (color: string) => void
  openLink?: (url: string, options?: { try_instant_view?: boolean }) => void
  BackButton?: {
    show?: () => void
    hide?: () => void
    onClick?: (cb: () => void) => void
    offClick?: (cb: () => void) => void
  }
}

const MINIAPP_BOT_ID_KEY = 'aah_tg_miniapp_bot_id'

export function getTelegramWebApp(): TelegramWebAppLike | null {
  if (typeof window === 'undefined') return null
  const tg = (window as any).Telegram?.WebApp
  return tg || null
}

export function isTelegramMiniApp(): boolean {
  const tg = getTelegramWebApp()
  return Boolean(tg && typeof tg.initData === 'string' && tg.initData.trim().length > 0)
}

export function resolveMiniAppBotId(): number {
  if (typeof window === 'undefined') return DEFAULT_MINIAPP_BOT_ID
  try {
    const url = new URL(window.location.href)
    const raw = Number(url.searchParams.get('botId'))
    if (Number.isFinite(raw) && raw > 0) {
      sessionStorage.setItem(MINIAPP_BOT_ID_KEY, String(raw))
      return raw
    }
    const cached = Number(sessionStorage.getItem(MINIAPP_BOT_ID_KEY))
    if (Number.isFinite(cached) && cached > 0) {
      return cached
    }
  } catch {
    // ignore
  }
  return DEFAULT_MINIAPP_BOT_ID
}

/**
 * 在 Telegram Mini App 环境中将大文件归档下载链接交给系统外部浏览器，
 * 避免 TG 内置 WebView 无法稳定下载大体积 ZIP 归档。
 * 返回 true 表示已接管下载；返回 false 表示普通浏览器环境，走默认链接行为即可。
 */
export function openExternalDownload(url: string): boolean {
  if (!url || !isTelegramMiniApp()) return false
  const tg = getTelegramWebApp()
  if (tg && typeof tg.openLink === 'function') {
    try {
      tg.openLink(url, { try_instant_view: false })
      return true
    } catch {
      return false
    }
  }
  return false
}
