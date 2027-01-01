import { reactive, computed } from 'vue'

export const DEFAULT_API_BASE = 'https://api.archive-at-home.org'

// 线上以 Cloudflare Pages 环境变量 ADMIN_TG_IDS 为准；此处仅作本地无 CF Functions 预览时的兜底
export const FALLBACK_ADMIN_TG_IDS: number[] = [8282768277]

// 预留的邮箱认证功能开关（后端开启 EMAIL_AUTH_ENABLED 后即可直接使用）
export const EMAIL_AUTH_RESERVED = true

const STORAGE_KEYS = {
  apiBase: 'aah_api_base',
  apiKey: 'aah_api_key',
  adminToken: 'aah_admin_token',
}

export interface AahUser {
  id: string
  email?: string | null
  nickname: string
  provider: string
  telegram_id?: number | null
  api_key: string
  status: 'active' | 'suspended' | 'banned' | string
  level: number
  last_used_at?: string | null
  created_at: string
}

export interface UserProfile {
  user: AahUser
  balance: number
}

export interface ParseResult {
  cached?: boolean
  gp_cost?: number
  archive_url?: string
  error?: string
}

export interface NodeInfo {
  have_free_quota: boolean
  gp_balance: number
  gp_cost_willingness: number
  version: string
  reported_at: string
}

export interface AdminHealthResponse {
  node_count: number
  nodes: Record<string, NodeInfo>
}

interface AuthState {
  apiBase: string
  apiKey: string
  user: AahUser | null
  balance: number | null
  loading: boolean
  initialized: boolean
  serverIsAdmin: boolean | null
  serverHasAdminToken: boolean | null
  adminToken: string
  adminVerified: boolean
}

const state = reactive<AuthState>({
  apiBase: DEFAULT_API_BASE,
  apiKey: '',
  user: null,
  balance: null,
  loading: false,
  initialized: false,
  serverIsAdmin: null,
  serverHasAdminToken: null,
  adminToken: '',
  adminVerified: false,
})

function isBrowser() {
  return typeof window !== 'undefined'
}

export function normalizeApiBase(url: string): string {
  const trimmed = (url || '').trim().replace(/\/+$/, '')
  return trimmed || DEFAULT_API_BASE
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  }

  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const res = await fetch(url, {
    ...options,
    headers,
  })

  const text = await res.text()
  let data: any = {}
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    data = { error: text || `HTTP ${res.status}` }
  }

  if (!res.ok) {
    const err = new Error(data?.error || `请求失败 (HTTP ${res.status})`) as Error & {
      status?: number
      code?: string
    }
    err.status = res.status
    err.code = data?.code
    throw err
  }

  return data as T
}

export async function checkAdminSession(): Promise<void> {
  if (!isBrowser() || !state.apiKey) {
    state.serverIsAdmin = null
    state.serverHasAdminToken = null
    return
  }

  try {
    const res = await fetch('/api/admin/session', {
      method: 'GET',
      cache: 'no-store',
      headers: { Authorization: `Bearer ${state.apiKey}` },
    })
    if (!res.ok) {
      // 本地 vitepress dev 无 CF Functions 时回退本地白名单
      state.serverIsAdmin = null
      state.serverHasAdminToken = null
      return
    }
    const contentType = res.headers.get('content-type') || ''
    if (!contentType.includes('application/json')) {
      state.serverIsAdmin = null
      state.serverHasAdminToken = null
      return
    }
    const data = await res.json()
    state.serverIsAdmin = Boolean(data?.isAdmin)
    state.serverHasAdminToken = Boolean(data?.hasAdminToken)
  } catch {
    state.serverIsAdmin = null
    state.serverHasAdminToken = null
  }
}

export function initAuthFromStorage() {
  if (!isBrowser() || state.initialized) return
  state.initialized = true

  const savedBase = localStorage.getItem(STORAGE_KEYS.apiBase)
  if (savedBase) {
    state.apiBase = normalizeApiBase(savedBase)
  }

  const savedAdmin = sessionStorage.getItem(STORAGE_KEYS.adminToken)
  if (savedAdmin) {
    state.adminToken = savedAdmin
  }

  const savedKey = localStorage.getItem(STORAGE_KEYS.apiKey)
  if (savedKey) {
    state.apiKey = savedKey
    refreshProfile().catch(() => {})
  }
}

export function setApiBase(url: string) {
  const normalized = normalizeApiBase(url)
  state.apiBase = normalized
  if (isBrowser()) {
    localStorage.setItem(STORAGE_KEYS.apiBase, normalized)
  }
}

export function saveApiKey(key: string) {
  state.apiKey = key.trim()
  if (isBrowser()) {
    if (state.apiKey) {
      localStorage.setItem(STORAGE_KEYS.apiKey, state.apiKey)
    } else {
      localStorage.removeItem(STORAGE_KEYS.apiKey)
    }
  }
}

export function logoutUser() {
  state.apiKey = ''
  state.user = null
  state.balance = null
  state.serverIsAdmin = null
  state.serverHasAdminToken = null
  if (isBrowser()) {
    localStorage.removeItem(STORAGE_KEYS.apiKey)
  }
}

export async function refreshProfile(keyOverride?: string): Promise<UserProfile> {
  const key = (keyOverride ?? state.apiKey).trim()
  if (!key) {
    throw new Error('缺少 API Key')
  }

  state.loading = true
  try {
    const profile = await requestJson<UserProfile>(
      `${state.apiBase}/api/v1/me`,
      { method: 'GET' },
      key
    )
    saveApiKey(profile.user?.api_key || key)
    state.user = profile.user
    state.balance = profile.balance
    // 同步向 Cloudflare Pages 校验管理员白名单 (ADMIN_TG_IDS)
    await checkAdminSession()
    return profile
  } catch (err: any) {
    if (err?.status === 401) {
      logoutUser()
    }
    throw err
  } finally {
    state.loading = false
  }
}

export async function refreshBalance(): Promise<number> {
  if (!state.apiKey) throw new Error('尚未登录')
  const res = await requestJson<{ balance: number }>(
    `${state.apiBase}/api/v1/me/balance`,
    { method: 'GET' },
    state.apiKey
  )
  state.balance = res.balance
  return res.balance
}

export async function resetUserApiKey(): Promise<string> {
  if (!state.apiKey) throw new Error('尚未登录')
  const res = await requestJson<{ api_key: string }>(
    `${state.apiBase}/api/v1/me/reset-key`,
    { method: 'POST' },
    state.apiKey
  )
  saveApiKey(res.api_key)
  if (state.user) {
    state.user = { ...state.user, api_key: res.api_key }
  }
  return res.api_key
}

export async function loginWithEmail(email: string, password: string): Promise<UserProfile> {
  state.loading = true
  try {
    const user = await requestJson<AahUser>(`${state.apiBase}/auth/login`, {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), password }),
    })
    if (!user.api_key) {
      throw new Error('登录成功但未返回 API Key')
    }
    saveApiKey(user.api_key)
    return await refreshProfile(user.api_key)
  } finally {
    state.loading = false
  }
}

export async function registerWithEmail(
  email: string,
  password: string,
  nickname?: string
): Promise<UserProfile> {
  state.loading = true
  try {
    const user = await requestJson<AahUser>(`${state.apiBase}/auth/register`, {
      method: 'POST',
      body: JSON.stringify({
        email: email.trim(),
        password,
        nickname: nickname?.trim() || '',
      }),
    })
    if (!user.api_key) {
      throw new Error('注册成功但未返回 API Key')
    }
    saveApiKey(user.api_key)
    return await refreshProfile(user.api_key)
  } finally {
    state.loading = false
  }
}

export function getTelegramLoginUrl(redirectPath = '/account.html'): string {
  if (!isBrowser()) return `${state.apiBase}/auth/telegram/login`
  const redirectUrl = new URL(redirectPath, window.location.origin).toString()
  const url = new URL('/auth/telegram/login', state.apiBase)
  url.searchParams.set('redirect_url', redirectUrl)
  url.searchParams.set('param_name', 'api_key')
  return url.toString()
}

export async function consumeTelegramCallback(): Promise<boolean> {
  if (!isBrowser()) return false
  const url = new URL(window.location.href)
  const key = url.searchParams.get('api_key') || url.searchParams.get('start')
  if (!key || !key.startsWith('sk-')) return false

  url.searchParams.delete('api_key')
  url.searchParams.delete('start')
  window.history.replaceState({}, '', url.pathname + url.search + url.hash)

  await refreshProfile(key)
  return true
}

export async function parseGallery(
  galleryId: string,
  galleryKey: string,
  force = false
): Promise<ParseResult> {
  if (!state.apiKey) throw new Error('请先登录账户')
  const res = await requestJson<ParseResult>(
    `${state.apiBase}/api/v1/parse`,
    {
      method: 'POST',
      headers: {
        'X-Client': 'web/official',
      },
      body: JSON.stringify({
        gallery_id: galleryId.trim(),
        gallery_key: galleryKey.trim(),
        force,
      }),
    },
    state.apiKey
  )
  refreshBalance().catch(() => {})
  return res
}

export function extractGalleryInput(input: string): { gid: string; token: string } | null {
  const trimmed = input.trim()
  const urlMatch = trimmed.match(/\/g\/(\d+)\/([a-fA-F0-9]+)/)
  if (urlMatch) {
    return { gid: urlMatch[1], token: urlMatch[2].toLowerCase() }
  }
  const pairMatch = trimmed.match(/^(\d+)[\s:/,]+([a-fA-F0-9]{8,})$/)
  if (pairMatch) {
    return { gid: pairMatch[1], token: pairMatch[2].toLowerCase() }
  }
  return null
}

// H@H 归档链接末尾数字为 2-bit 位掩码：
// Bit 0 (+1): 0 = 原档 (Original), 1 = 重采样 (Resampled 1280x)
// Bit 1 (+2): 0 = 英文/默认标题, 2 = 日语标题 (若无日语标题则回退默认标题)
// 组合: 0=原档英文, 1=重采样英文, 2=原档日语, 3=重采样日语
const HATH_ARCHIVE_RE = /^(https?:\/\/[^/]+\/archive\/[^/]+\/[^/]+\/[^/]+)\/(\d+)(\?.*)?$/i

export function isHathArchiveUrl(rawUrl?: string | null): boolean {
  if (!rawUrl) return false
  return HATH_ARCHIVE_RE.test(rawUrl.trim())
}

export function buildArchiveVariantUrl(
  rawUrl: string,
  options: { resampled: boolean; jpTitle: boolean; directDownload?: boolean }
): string {
  const trimmed = (rawUrl || '').trim()
  const match = trimmed.match(HATH_ARCHIVE_RE)
  if (!match) return trimmed

  const base = match[1]
  const flag = (options.resampled ? 1 : 0) + (options.jpTitle ? 2 : 0)
  const query = options.directDownload === false ? '' : '?start=1'
  return `${base}/${flag}${query}`
}

// ── Admin API（优先走 CF Pages 免 Token 代理，支持手动 Token 应急/本地调试） ──

async function requestAdmin<T>(subPath: string, options: RequestInit = {}): Promise<T> {
  // 如果用户手动输入了临时 Admin Token，则直连后端
  if (state.adminToken) {
    return await requestJson<T>(
      `${state.apiBase}/api/v1/admin/${subPath}`,
      options,
      state.adminToken
    )
  }

  // 默认走 Cloudflare Pages Function 服务端代理（校验管理员 TG 后自动附加 CF 后台 ADMIN_TOKEN）
  if (!state.apiKey) {
    throw new Error('请先使用管理员 Telegram 账号登录')
  }
  return await requestJson<T>(`/api/admin/${subPath}`, options, state.apiKey)
}

export async function adminLogin(token: string): Promise<AdminHealthResponse> {
  const trimmed = token.trim()
  if (!trimmed) throw new Error('请输入 Admin Token')
  const health = await requestJson<AdminHealthResponse>(
    `${state.apiBase}/api/v1/admin/health`,
    { method: 'GET' },
    trimmed
  )
  state.adminToken = trimmed
  state.adminVerified = true
  if (isBrowser()) {
    sessionStorage.setItem(STORAGE_KEYS.adminToken, trimmed)
  }
  return health
}

export function adminLogout() {
  state.adminToken = ''
  state.adminVerified = false
  if (isBrowser()) {
    sessionStorage.removeItem(STORAGE_KEYS.adminToken)
  }
}

export async function adminGetHealth(): Promise<AdminHealthResponse> {
  const res = await requestAdmin<AdminHealthResponse>('health', { method: 'GET' })
  state.adminVerified = true
  return res
}

export async function adminGetUser(userId: string): Promise<UserProfile> {
  return await requestAdmin<UserProfile>(`users/${encodeURIComponent(userId.trim())}`, {
    method: 'GET',
  })
}

export async function adminSetUserStatus(
  userId: string,
  status: 'active' | 'suspended' | 'banned'
): Promise<{ success: boolean; message: string }> {
  return await requestAdmin(`users/${encodeURIComponent(userId.trim())}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  })
}

export async function adminSetUserLevel(
  userId: string,
  level: number
): Promise<{ success: boolean; message: string }> {
  return await requestAdmin(`users/${encodeURIComponent(userId.trim())}/level`, {
    method: 'PUT',
    body: JSON.stringify({ level }),
  })
}

export function useAuthStore() {
  const isLoggedIn = computed(() => Boolean(state.user && state.apiKey))
  const isSiteAdmin = computed(() => {
    if (!isLoggedIn.value) return false
    if (state.serverIsAdmin !== null) return state.serverIsAdmin
    const tgId = state.user?.telegram_id
    return tgId != null && FALLBACK_ADMIN_TG_IDS.includes(Number(tgId))
  })
  return {
    state,
    isLoggedIn,
    isSiteAdmin,
    initAuthFromStorage,
    checkAdminSession,
    setApiBase,
    saveApiKey,
    logoutUser,
    refreshProfile,
    refreshBalance,
    resetUserApiKey,
    loginWithEmail,
    registerWithEmail,
    getTelegramLoginUrl,
    consumeTelegramCallback,
    parseGallery,
    extractGalleryInput,
    adminLogin,
    adminLogout,
    adminGetHealth,
    adminGetUser,
    adminSetUserStatus,
    adminSetUserLevel,
  }
}
