import { reactive, computed } from 'vue'

export const DEFAULT_API_BASE = 'https://api.archive-at-home.org'
export const TELEGRAM_LOGIN_BOT = 'ArchiveAtHome_Loginbot'
export const DEFAULT_MINIAPP_BOT_ID = 8649940793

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
  google_id?: string | null
  api_key: string
  status: 'active' | 'suspended' | 'banned' | string
  level: number
  last_used_at?: string | null
  created_at: string
}

export interface UserProfile {
  user: AahUser
  balance: number
  effective_level?: number
  boosted?: boolean
  boost_count?: number
  boost_channel?: string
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
  paused?: boolean
  free_quota_only?: boolean
  override?: { paused?: boolean; free_quota_only?: boolean } | null
}

/**
 * 统一判定节点的配额工作模式（区分「仅免费」「免费 + GP」「仅 GP」「无可用配额」）：
 * 当节点配置 max_gp_cost: 0（不消耗 GP，上报 gp_balance=0）或开启 free_quota_only 且有免费配额时，显示「仅免费」。
 */
export function getNodeQuotaBadge(node: {
  have_free_quota?: boolean | null
  gp_balance?: number | null
  free_quota_only?: boolean | null
  override?: { free_quota_only?: boolean | null } | null
}): { label: string; badgeClass: string } {
  const hasFree = Boolean(node.have_free_quota)
  const freeOnly = Boolean(node.free_quota_only || node.override?.free_quota_only)
  const hasGp = !freeOnly && Number(node.gp_balance || 0) > 0
  if (hasFree && hasGp) return { label: '免费 + GP', badgeClass: 'aah-badge-emerald' }
  if (hasFree && !hasGp) return { label: '仅免费', badgeClass: 'aah-badge-sky' }
  if (!hasFree && hasGp) return { label: '仅 GP', badgeClass: 'aah-badge-amber' }
  return { label: '无可用配额', badgeClass: 'aah-badge-rose' }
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
  effectiveLevel: number | null
  boosted: boolean
  boostCount: number
  boostChannel: string
  loading: boolean
  initialized: boolean
  serverIsAdmin: boolean | null
  serverIsRootTgAdmin: boolean | null
  serverIsPrivileged: boolean | null
  serverRole: 'admin' | 'privileged' | 'node_owner' | 'user' | null
  serverRoleTier: 'root_admin' | 'admin' | 'privileged' | 'node_owner' | 'user' | null
  serverHasAdminToken: boolean | null
  serverHasNodePrivateKey: boolean | null
  serverHasMailSender: boolean | null
  serverWebmailUrl: string
  adminToken: string
  adminVerified: boolean
  loginModalOpen: boolean
}

const state = reactive<AuthState>({
  apiBase: DEFAULT_API_BASE,
  apiKey: '',
  user: null,
  balance: null,
  effectiveLevel: null,
  boosted: false,
  boostCount: 0,
  boostChannel: '',
  loading: false,
  initialized: false,
  serverIsAdmin: null,
  serverIsRootTgAdmin: null,
  serverIsPrivileged: null,
  serverRole: null,
  serverRoleTier: null,
  serverHasAdminToken: null,
  serverHasNodePrivateKey: null,
  serverHasMailSender: null,
  serverWebmailUrl: '',
  adminToken: '',
  adminVerified: false,
  loginModalOpen: false,
})

export function openLoginModal() {
  state.loginModalOpen = true
}

export function closeLoginModal() {
  state.loginModalOpen = false
}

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
    state.serverIsPrivileged = null
    state.serverRole = null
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
      state.serverIsAdmin = null
      state.serverIsPrivileged = null
      state.serverRole = null
      state.serverHasAdminToken = null
      return
    }
    const contentType = res.headers.get('content-type') || ''
    if (!contentType.includes('application/json')) {
      state.serverIsAdmin = null
      state.serverIsPrivileged = null
      state.serverRole = null
      state.serverHasAdminToken = null
      return
    }
    const data = await res.json()
    state.serverIsAdmin = Boolean(data?.isAdmin)
    state.serverIsRootTgAdmin = Boolean(data?.isRootTgAdmin)
    state.serverIsPrivileged = Boolean(data?.isPrivileged)
    state.serverRole =
      data?.role === 'admin' || data?.role === 'privileged' || data?.role === 'node_owner'
        ? data.role
        : state.serverIsAdmin
          ? 'admin'
          : state.serverIsPrivileged
            ? 'privileged'
            : 'user'
    state.serverRoleTier =
      data?.roleTier === 'root_admin' ||
      data?.roleTier === 'admin' ||
      data?.roleTier === 'privileged' ||
      data?.roleTier === 'node_owner'
        ? data.roleTier
        : state.serverIsRootTgAdmin
          ? 'root_admin'
          : state.serverRole
    state.serverHasAdminToken = Boolean(data?.hasAdminToken)
    state.serverHasNodePrivateKey = Boolean(data?.hasNodePrivateKey)
    state.serverHasMailSender = Boolean(data?.hasMailSender)
    state.serverWebmailUrl = String(data?.webmailUrl || '')
  } catch {
    state.serverIsAdmin = null
    state.serverIsPrivileged = null
    state.serverRole = null
    state.serverHasAdminToken = null
    state.serverHasNodePrivateKey = null
    state.serverHasMailSender = null
    state.serverWebmailUrl = ''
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
  state.effectiveLevel = null
  state.boosted = false
  state.boostCount = 0
  state.boostChannel = ''
  state.serverIsAdmin = null
  state.serverIsPrivileged = null
  state.serverRole = null
  state.serverHasAdminToken = null
  if (isBrowser()) {
    localStorage.removeItem(STORAGE_KEYS.apiKey)
  }
}

function applyProfileToState(profile: UserProfile, fallbackKey?: string) {
  saveApiKey(profile.user?.api_key || fallbackKey || state.apiKey)
  state.user = profile.user
  state.balance = profile.balance
  state.effectiveLevel =
    typeof profile.effective_level === 'number'
      ? profile.effective_level
      : (profile.user?.level ?? 0)
  state.boosted = Boolean(profile.boosted)
  state.boostCount = Number(profile.boost_count || 0)
  state.boostChannel = profile.boost_channel || ''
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
    applyProfileToState(profile, key)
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

export async function refreshBoostStatus(): Promise<UserProfile> {
  if (!state.apiKey) throw new Error('尚未登录')
  const profile = await requestJson<UserProfile>(
    `${state.apiBase}/api/v1/me/refresh-boost`,
    { method: 'POST' },
    state.apiKey
  )
  applyProfileToState(profile)
  return profile
}

export function getGoogleLoginUrl(redirectPath = '/account.html'): string {
  if (!isBrowser()) return `${state.apiBase}/auth/google/login`
  const redirectUrl = new URL(redirectPath, window.location.origin).toString()
  const url = new URL('/auth/google/login', state.apiBase)
  url.searchParams.set('redirect_url', redirectUrl)
  url.searchParams.set('param_name', 'api_key')
  return url.toString()
}

export async function startBindTelegram(redirectPath = '/account.html'): Promise<string> {
  if (!state.apiKey) throw new Error('尚未登录')
  const redirectUrl = isBrowser()
    ? new URL(redirectPath, window.location.origin).toString()
    : ''
  const res = await requestJson<{ bind_url: string }>(
    `${state.apiBase}/api/v1/me/bind-telegram/init`,
    {
      method: 'POST',
      body: JSON.stringify({ redirect_url: redirectUrl }),
    },
    state.apiKey
  )
  return res.bind_url
}

export async function startBindGoogle(redirectPath = '/account.html'): Promise<string> {
  if (!state.apiKey) throw new Error('尚未登录')
  const redirectUrl = isBrowser()
    ? new URL(redirectPath, window.location.origin).toString()
    : ''
  const res = await requestJson<{ auth_url: string }>(
    `${state.apiBase}/api/v1/me/bind-google/init`,
    {
      method: 'POST',
      body: JSON.stringify({ redirect_url: redirectUrl }),
    },
    state.apiKey
  )
  return res.auth_url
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

export function getTelegramLoginUrl(redirectPath = '/account.html', popup = false): string {
  if (!isBrowser()) return `${state.apiBase}/auth/telegram/login`
  const redirectUrl = new URL(redirectPath, window.location.origin)
  if (popup) {
    redirectUrl.searchParams.set('popup', '1')
  }
  const url = new URL('/auth/telegram/login', state.apiBase)
  url.searchParams.set('redirect_url', redirectUrl.toString())
  url.searchParams.set('param_name', 'api_key')
  if (popup) {
    url.searchParams.set('mode', 'popup')
  }
  return url.toString()
}

export async function loginWithTelegramMiniApp(
  initData: string,
  botId: number = DEFAULT_MINIAPP_BOT_ID
): Promise<UserProfile> {
  if (!initData) {
    throw new Error('缺少 Telegram Mini App 认证数据')
  }
  state.loading = true
  try {
    const res = await requestJson<{ api_key?: string; user?: AahUser }>(
      `${state.apiBase}/auth/telegram/callback?type=miniapp`,
      {
        method: 'POST',
        body: JSON.stringify({
          initData,
          botId: Number(botId) || DEFAULT_MINIAPP_BOT_ID,
        }),
      }
    )
    const key = (res?.api_key || res?.user?.api_key || '').trim()
    if (!key) {
      throw new Error('Mini App 认证成功，但未返回 API Key')
    }
    const profile = await refreshProfile(key)
    state.loginModalOpen = false
    return profile
  } finally {
    state.loading = false
  }
}

export async function loginWithTelegramWidget(
  telegramUser: Record<string, unknown>
): Promise<UserProfile> {
  state.loading = true
  try {
    const res = await requestJson<{ api_key?: string; user?: AahUser }>(
      `${state.apiBase}/auth/telegram/callback`,
      {
        method: 'POST',
        body: JSON.stringify(telegramUser),
      }
    )
    const key = (res?.api_key || res?.user?.api_key || '').trim()
    if (!key) {
      throw new Error('Telegram 登录成功，但未返回 API Key')
    }
    const profile = await refreshProfile(key)
    state.loginModalOpen = false
    return profile
  } finally {
    state.loading = false
  }
}

export function openAuthPopup(
  authUrl: string,
  callbacks?: {
    onSuccess?: (info: { apiKey?: string; bound?: string | null }) => void
    onError?: (msg: string) => void
    onClose?: () => void
  }
): boolean {
  if (!isBrowser()) return false
  const width = 460
  const height = 580
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2))
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2))
  const popup = window.open(
    authUrl,
    'aah_auth_popup',
    `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
  )
  if (!popup) {
    // 浏览器拦截弹窗时自动回退到当前页跳转
    window.location.href = authUrl
    return false
  }

  const allowedOrigins = new Set<string>([window.location.origin])
  try {
    allowedOrigins.add(new URL(state.apiBase).origin)
  } catch {
    // ignore
  }

  let finished = false
  const cleanup = () => {
    window.removeEventListener('message', onMessage)
    window.removeEventListener('storage', onStorage)
    window.clearInterval(pollTimer)
  }

  const completeWithKey = async (key: string, bound?: string | null) => {
    if (finished) return
    finished = true
    cleanup()
    try {
      await refreshProfile(key)
      state.loginModalOpen = false
      callbacks?.onSuccess?.({ apiKey: key, bound })
    } catch (err: any) {
      callbacks?.onError?.(err?.message || '同步登录状态失败')
    }
  }

  const onMessage = (ev: MessageEvent) => {
    if (!allowedOrigins.has(ev.origin)) return
    const payload = ev.data
    if (!payload || payload.type !== 'aah-auth-complete') return
    if (payload.error) {
      finished = true
      cleanup()
      callbacks?.onError?.(String(payload.error))
      return
    }
    const key = typeof payload.api_key === 'string' ? payload.api_key.trim() : ''
    if (key && key.startsWith('sk-')) {
      completeWithKey(key, payload.bound || null)
    } else if (payload.bound && state.apiKey) {
      completeWithKey(state.apiKey, String(payload.bound))
    }
  }

  const onStorage = (ev: StorageEvent) => {
    if (ev.key !== STORAGE_KEYS.apiKey || !ev.newValue) return
    const key = ev.newValue.trim()
    if (key.startsWith('sk-')) {
      completeWithKey(key, null)
    }
  }

  window.addEventListener('message', onMessage)
  window.addEventListener('storage', onStorage)

  const pollTimer = window.setInterval(() => {
    if (popup.closed) {
      cleanup()
      if (!finished) {
        callbacks?.onClose?.()
      }
    }
  }, 400)

  return true
}

export async function consumeOAuthCallback(): Promise<{
  loggedIn?: boolean
  bound?: string | null
  error?: string | null
}> {
  if (!isBrowser()) return {}
  const url = new URL(window.location.href)
  const key = url.searchParams.get('api_key') || url.searchParams.get('start')
  const bound = url.searchParams.get('bound')
  const authError = url.searchParams.get('auth_error')
  const isPopup = url.searchParams.get('popup') === '1'

  if (!key && !bound && !authError) return {}

  url.searchParams.delete('api_key')
  url.searchParams.delete('start')
  url.searchParams.delete('bound')
  url.searchParams.delete('auth_error')
  url.searchParams.delete('popup')
  window.history.replaceState({}, '', url.pathname + url.search + url.hash)

  const notifyOpenerAndClose = (payload: Record<string, unknown>) => {
    if (!isPopup) return
    try {
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage({ type: 'aah-auth-complete', ...payload }, window.location.origin)
      }
    } catch {
      // ignore cross-origin opener errors (storage event still covers it)
    }
    window.setTimeout(() => {
      try {
        window.close()
      } catch {
        // ignore
      }
    }, 150)
  }

  if (authError) {
    notifyOpenerAndClose({ error: authError })
    return { error: authError }
  }

  if (key && key.startsWith('sk-')) {
    await refreshProfile(key)
    notifyOpenerAndClose({ api_key: key })
    return { loggedIn: true }
  }

  if (bound && state.apiKey) {
    await refreshProfile()
    notifyOpenerAndClose({ bound, api_key: state.apiKey })
    return { bound }
  }

  notifyOpenerAndClose({ bound })
  return { bound }
}

export async function consumeTelegramCallback(): Promise<boolean> {
  const res = await consumeOAuthCallback()
  return Boolean(res.loggedIn)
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

export async function adminGetUser(userIdOrTgId: string): Promise<UserProfile> {
  const q = userIdOrTgId.trim()
  if (/^\d{5,15}$/.test(q)) {
    try {
      return await requestAdmin<UserProfile>(`users/by-telegram/${encodeURIComponent(q)}`, {
        method: 'GET',
      })
    } catch {
      // fall through to direct user id lookup
    }
  }
  return await requestAdmin<UserProfile>(`users/${encodeURIComponent(q)}`, {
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

export type DefenseMode = 'off' | 'conservative' | 'aggressive'

export interface DefenseModeState {
  mode: DefenseMode
  updated_by: string | null
  updated_at: number | null
  downgraded_count?: number
}

export async function adminGetDefenseMode(): Promise<DefenseModeState> {
  return await requestAdmin<DefenseModeState>('defense-mode', { method: 'GET' })
}

export async function adminSetDefenseMode(
  mode: DefenseMode
): Promise<DefenseModeState & { ok: boolean }> {
  const actor = state.user?.telegram_id
    ? `tg:${state.user.telegram_id}`
    : state.user?.email
      ? `email:${state.user.email}`
      : 'web:admin'
  return await requestAdmin<DefenseModeState & { ok: boolean }>('defense-mode', {
    method: 'PUT',
    body: JSON.stringify({ mode, updated_by: actor }),
  })
}

export async function adminSetUserBalance(
  userId: string,
  mode: 'full' | 'zero' | 'set' = 'full',
  balance?: number
): Promise<{ success: boolean; balance: number; capacity: number; message: string }> {
  return await requestAdmin(`users/${encodeURIComponent(userId.trim())}/balance`, {
    method: 'POST',
    body: JSON.stringify({ mode, ...(balance !== undefined ? { balance } : {}) }),
  })
}

export interface NodeSignResult {
  node_id: string
  signature: string
  auth_token: string
  config_yaml: string
}

export async function adminSignNode(nodeId: string): Promise<NodeSignResult> {
  if (!state.apiKey) throw new Error('请先使用管理员 Telegram 账号登录')
  return await requestJson<NodeSignResult>(
    '/api/admin/sign-node',
    {
      method: 'POST',
      body: JSON.stringify({ node_id: nodeId.trim() }),
    },
    state.apiKey
  )
}

export interface MailMessageRecord {
  id: string
  direction: 'inbound' | 'outbound'
  source: 'email' | 'web' | 'telegram' | string
  from_addr: string
  to_addr: string
  subject: string
  body_text: string
  attachments: Array<{ filename: string; mimeType: string; size: number; dataUrl?: string }>
  status: 'received' | 'sent' | 'failed' | string
  error_message?: string | null
  resend_id?: string | null
  created_at: number
}

export async function adminGetMailConfig(): Promise<{
  webmail_url: string
  mail_from: string
  send_enabled: boolean
  db_enabled: boolean
  inbox: MailMessageRecord[]
  outbox: MailMessageRecord[]
}> {
  if (!state.apiKey) throw new Error('请先使用管理员 Telegram 账号登录')
  return await requestJson('/api/admin/mail', { method: 'GET' }, state.apiKey)
}

export async function adminSendMail(payload: {
  to: string
  subject: string
  text?: string
  html?: string
  reply_to?: string
}): Promise<{ ok: boolean; id?: string | null; to: string[] }> {
  if (!state.apiKey) throw new Error('请先使用管理员 Telegram 账号登录')
  return await requestJson(
    '/api/admin/mail',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    state.apiKey
  )
}

export async function adminDeleteMail(id: string): Promise<{ ok: boolean }> {
  if (!state.apiKey) throw new Error('请先使用管理员 Telegram 账号登录')
  return await requestJson(
    `/api/admin/mail?id=${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    state.apiKey
  )
}

export interface SiteRoleItem {
  identifier: string
  role: 'admin' | 'privileged'
  note: string | null
  updated_by: string | null
  updated_at: number
}

export interface SponsorItem {
  id: string
  user_id: string
  tg_id: string | null
  level: number
  expires_at: number | null
  status: string
  note: string | null
  granted_by: string | null
  created_at: number
  updated_at: number
}

export interface RedeemCodeItem {
  code: string
  level: number
  duration_days: number
  max_uses: number
  used_count: number
  note: string | null
  created_by: string | null
  created_at: number
}

export interface PartnerBotItem {
  client_id: string
  bot_username: string
  display_name: string
  client_secret: string
  tier: string
  gp_multiplier: number
  quota_multiplier: number
  prefer_node_id: string | null
  allow_preview_check: number
  allow_oauth_handoff: number
  enabled: number
  note: string | null
  created_at: number
  updated_at: number
}

export async function adminGetRoles(): Promise<{
  db_enabled: boolean
  root_admin_tg_ids: string[]
  root_admin_emails: string[]
  env_privileged_ids: string[]
  roles: SiteRoleItem[]
}> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson('/api/admin/roles', { method: 'GET' }, state.apiKey)
}

export async function adminSaveRole(payload: {
  identifier: string
  role: 'admin' | 'privileged'
  note?: string
}): Promise<{ ok: boolean; item: SiteRoleItem }> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson(
    '/api/admin/roles',
    { method: 'POST', body: JSON.stringify(payload) },
    state.apiKey
  )
}

export async function adminDeleteRole(identifier: string): Promise<{ ok: boolean }> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson(
    `/api/admin/roles?identifier=${encodeURIComponent(identifier)}`,
    { method: 'DELETE' },
    state.apiKey
  )
}

export async function adminGetSponsors(): Promise<{
  db_enabled: boolean
  sponsors: SponsorItem[]
  redeem_codes: RedeemCodeItem[]
}> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson('/api/admin/sponsors', { method: 'GET' }, state.apiKey)
}

export async function adminGrantSponsor(payload: {
  user_id: string
  level: number
  duration_days: number
  note?: string
}): Promise<{ ok: boolean; sponsor: SponsorItem }> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson(
    '/api/admin/sponsors',
    { method: 'POST', body: JSON.stringify({ action: 'grant', ...payload }) },
    state.apiKey
  )
}

export async function adminGenRedeemCode(payload: {
  level: number
  duration_days: number
  max_uses: number
  note?: string
}): Promise<{ ok: boolean; redeem_code: RedeemCodeItem }> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson(
    '/api/admin/sponsors',
    { method: 'POST', body: JSON.stringify({ action: 'gencode', ...payload }) },
    state.apiKey
  )
}

export async function adminSweepSponsors(): Promise<{
  ok: boolean
  checked: number
  downgraded: number
  errors: string[]
}> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson(
    '/api/admin/sponsors',
    { method: 'POST', body: JSON.stringify({ action: 'sweep' }) },
    state.apiKey
  )
}

export async function adminRevokeSponsor(id: string): Promise<{ ok: boolean; warning?: string | null }> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson(
    `/api/admin/sponsors?id=${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    state.apiKey
  )
}

export async function adminDeleteRedeemCode(code: string): Promise<{ ok: boolean }> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson(
    `/api/admin/sponsors?code=${encodeURIComponent(code)}`,
    { method: 'DELETE' },
    state.apiKey
  )
}

export interface AdminUserDailyGrowth {
  day: string
  label: string
  total: number
  tg_new: number
  google_new: number
  bound_new: number
}

export interface AdminUserStats {
  ok: boolean
  days: number
  total_users: number
  tg_only: number
  google_only: number
  tg_and_google: number
  tg_total: number
  google_total: number
  banned_users: number
  new_24h: number
  new_7d: number
  bound_7d: number
  period: {
    total: number
    tg_new: number
    google_new: number
    bound_new: number
  }
  daily: AdminUserDailyGrowth[]
  generated_at: string
}

export async function adminGetUserStats(days: 7 | 14 | 30 = 14): Promise<AdminUserStats> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson(`/api/admin/user-stats?days=${days}`, { method: 'GET' }, state.apiKey)
}

export async function adminGetPartnerBots(): Promise<{
  db_enabled: boolean
  bots: PartnerBotItem[]
  backend_json: string
}> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson('/api/admin/partner-bots', { method: 'GET' }, state.apiKey)
}

export async function adminSavePartnerBot(payload: {
  client_id: string
  bot_username: string
  display_name?: string
  tier?: 'verified' | 'partner'
  gp_multiplier: number
  quota_multiplier: number
  prefer_node_id?: string
  allow_preview_check?: boolean
  allow_oauth_handoff?: boolean
  enabled?: boolean
  rotate_secret?: boolean
  note?: string
}): Promise<{ ok: boolean; bot: PartnerBotItem }> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson(
    '/api/admin/partner-bots',
    { method: 'POST', body: JSON.stringify(payload) },
    state.apiKey
  )
}

export interface NodeBindingItem {
  node_id: string
  owner_tg_id?: string
  owner_username?: string | null
  owner_name?: string | null
  note: string | null
  delivery_status?: 'none' | 'pending' | 'sent' | string
  delivered_at?: number | null
  created_by?: string | null
  created_at?: number
  updated_at?: number
}

export async function adminGetNodeBindings(): Promise<{
  db_enabled: boolean
  nodes: NodeBindingItem[]
}> {
  if (!state.apiKey) throw new Error('请先登录授权账号')
  return await requestJson('/api/admin/nodes', { method: 'GET' }, state.apiKey)
}

export async function adminSuggestNodeId(ownerTgIdOrUsername: string): Promise<{
  ok: boolean
  node_id: string
  owner_tg_id: string
  owner_username: string | null
  owner_name: string | null
}> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson(
    '/api/admin/nodes',
    {
      method: 'POST',
      body: JSON.stringify({ action: 'suggest_id', owner_tg_id: ownerTgIdOrUsername.trim() }),
    },
    state.apiKey
  )
}

export async function adminSaveNodeBinding(payload: {
  node_id?: string
  owner_tg_id: string
  owner_username?: string | null
  owner_name?: string | null
  note?: string
  auto_privilege?: boolean
  queue_for_bot?: boolean
  pending_signature?: string
  pending_auth_token?: string
  pending_config_yaml?: string
}): Promise<{
  ok: boolean
  node: NodeBindingItem
  privilege: string
  claim_link: string
}> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson(
    '/api/admin/nodes',
    { method: 'POST', body: JSON.stringify(payload) },
    state.apiKey
  )
}

export interface NodeScheduleOverride {
  paused: boolean
  free_quota_only: boolean
  gp_cost_willingness?: number | null
  max_daily_gp?: number | null
  updated_at?: number
}

export interface MyNodeItem extends NodeBindingItem {
  online: boolean
  today_gp: number
  override: NodeScheduleOverride | null
  info: (AdminNodeInfo & {
    paused?: boolean
    free_quota_only?: boolean
    max_gp_cost?: number | null
    remote_control_enabled?: boolean
    remote_control_require_signature?: boolean
    allow_cookie_update?: boolean
  }) | null
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * 在浏览器本地用节点主独占的 remote_control.secret 计算 HMAC-SHA256 签名；
 * 口令本身绝不离开浏览器，与 Go 节点侧 model.VerifyConfigUpdateSignature 字节级一致。
 */
export async function signNodeConfigUpdateInBrowser(
  secret: string,
  payload: {
    node_id: string
    request_id: string
    timestamp: number
    paused?: boolean
    free_quota_only?: boolean
    gp_cost_willingness?: number
    max_gp_cost?: number
    cookie?: string
  }
): Promise<string> {
  const boolStr = (v?: boolean) => (v === undefined ? '' : v ? 'true' : 'false')
  const intStr = (v?: number) => (v === undefined ? '' : String(v))
  const cookieHash = payload.cookie ? await sha256Hex(payload.cookie) : ''
  const canonical = [
    'aah-node-ctrl-v1',
    payload.node_id,
    payload.request_id,
    String(payload.timestamp),
    boolStr(payload.paused),
    boolStr(payload.free_quota_only),
    intStr(payload.gp_cost_willingness),
    intStr(payload.max_gp_cost),
    cookieHash,
  ].join('\n')

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(canonical))
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export interface PublicStatsResponse {
  ok: boolean
  backend_stats_ready: boolean
  generated_at: string
  pool: {
    online_nodes: number
    free_quota_nodes: number
    total_gp_balance: number
  }
  parse: {
    tasks_24h: number
    success_24h: number
    free_tasks_24h: number
    gp_spent_24h: number
    tasks_7d: number
    success_7d: number
    gp_spent_7d: number
    tasks_total: number
    success_total: number
    gp_spent_total: number
    hourly_24h: Array<{ hour: string; tasks: number; success: number; gp_spent: number }>
    daily_7d: Array<{ day: string; tasks: number; success: number; gp_spent: number }>
  } | null
}

export interface DetailedNodeStatItem {
  node_id: string
  online: boolean
  is_mine: boolean
  note: string | null
  owner_tg_id?: string
  version: string | null
  gp_balance: number | null
  have_free_quota: boolean
  gp_cost_willingness: number | null
  paused: boolean
  free_quota_only: boolean
  reported_at: string | null
  tasks_24h: number
  success_24h: number
  free_tasks_24h: number
  gp_spent_24h: number
  tasks_7d: number
  success_7d: number
  gp_spent_7d: number
  tasks_total: number
  success_total: number
  gp_spent_total: number
  last_task_at: string | null
}

export async function getPublicStats(): Promise<PublicStatsResponse> {
  return await requestJson<PublicStatsResponse>('/api/public-stats', { method: 'GET' })
}

export async function getDetailedNodeStats(): Promise<{
  ok: boolean
  role_tier: string
  task_stats_ready: boolean
  generated_at: string
  nodes: DetailedNodeStatItem[]
}> {
  if (!state.apiKey) throw new Error('请先登录')
  return await requestJson('/api/stats/nodes', { method: 'GET' }, state.apiKey)
}

export async function getMyNodes(): Promise<{
  db_enabled: boolean
  control_supported: boolean
  nodes: MyNodeItem[]
}> {
  if (!state.apiKey) throw new Error('请先登录')
  return await requestJson('/api/my-nodes', { method: 'GET' }, state.apiKey)
}

export async function updateMyNodeOverride(payload: {
  node_id: string
  paused: boolean
  free_quota_only: boolean
  gp_cost_willingness?: number | null
  max_daily_gp?: number | null
}): Promise<{ success: boolean }> {
  if (!state.apiKey) throw new Error('请先登录')
  return await requestJson(
    '/api/my-nodes',
    { method: 'PUT', body: JSON.stringify(payload) },
    state.apiKey
  )
}

export async function sendMyNodeRemoteConfig(
  secret: string,
  payload: {
    node_id: string
    paused?: boolean
    free_quota_only?: boolean
    gp_cost_willingness?: number
    max_gp_cost?: number
    cookie?: string
  },
  options: { requireSignature?: boolean } = {}
): Promise<{ success: boolean; message?: string; error?: string }> {
  if (!state.apiKey) throw new Error('请先登录')
  const cleanSecret = (secret || '').trim()
  const needSig = options.requireSignature !== false
  if (needSig && cleanSecret.length < 8) {
    throw new Error('该节点启用了零信任签名模式，请输入节点本地配置的 remote_control.secret（至少 8 位）')
  }
  if (!needSig && cleanSecret.length > 0 && cleanSecret.length < 8) {
    throw new Error('若填写 remote_control.secret，长度需至少 8 位（绑定账户免密模式请留空）')
  }
  const request_id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`
  const timestamp = Math.floor(Date.now() / 1000)
  const reqBody = {
    request_id,
    node_id: payload.node_id,
    timestamp,
    ...(payload.paused !== undefined ? { paused: payload.paused } : {}),
    ...(payload.free_quota_only !== undefined ? { free_quota_only: payload.free_quota_only } : {}),
    ...(payload.gp_cost_willingness !== undefined
      ? { gp_cost_willingness: payload.gp_cost_willingness }
      : {}),
    ...(payload.max_gp_cost !== undefined ? { max_gp_cost: payload.max_gp_cost } : {}),
    ...(payload.cookie ? { cookie: payload.cookie } : {}),
  }
  const signature = cleanSecret ? await signNodeConfigUpdateInBrowser(cleanSecret, reqBody) : ''
  return await requestJson(
    '/api/my-nodes',
    {
      method: 'POST',
      body: JSON.stringify(signature ? { ...reqBody, signature } : reqBody),
    },
    state.apiKey
  )
}

export async function adminDeleteNodeBinding(
  nodeId: string,
  revokePrivilege = false
): Promise<{ ok: boolean; revoked_privilege: boolean }> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson(
    `/api/admin/nodes?node_id=${encodeURIComponent(nodeId)}${revokePrivilege ? '&revoke_privilege=1' : ''}`,
    { method: 'DELETE' },
    state.apiKey
  )
}

export interface NodeNotificationRecordItem {
  id: string
  node_id: string
  owner_tg_id: string
  title: string | null
  message: string
  include_release_btn: number
  status: 'sent' | 'pending' | 'failed' | string
  error_message: string | null
  sent_by: string | null
  created_at: number
  delivered_at: number | null
}

export interface NotifyNodesResultItem {
  node_id: string
  owner_tg_id: string | null
  owner_label: string | null
  status: 'sent' | 'pending' | 'unbound' | 'failed'
  error?: string | null
}

export interface NotifyNodesResponse {
  ok: boolean
  sent: number
  pending: number
  unbound: number
  failed: number
  results: NotifyNodesResultItem[]
}

export async function adminGetNodeNotifications(): Promise<{
  ok: boolean
  db_enabled: boolean
  bot_connected: boolean
  notifications: NodeNotificationRecordItem[]
}> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson('/api/admin/notify-nodes', { method: 'GET' }, state.apiKey)
}

export async function adminNotifyNodes(payload: {
  node_ids: string[]
  title?: string
  message: string
  include_release_btn?: boolean
}): Promise<NotifyNodesResponse> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson<NotifyNodesResponse>(
    '/api/admin/notify-nodes',
    { method: 'POST', body: JSON.stringify(payload) },
    state.apiKey
  )
}

export async function adminDeletePartnerBot(clientId: string): Promise<{ ok: boolean }> {
  if (!state.apiKey) throw new Error('请先登录管理员账号')
  return await requestJson(
    `/api/admin/partner-bots?client_id=${encodeURIComponent(clientId)}`,
    { method: 'DELETE' },
    state.apiKey
  )
}

export function useAuthStore() {
  const isLoggedIn = computed(() => Boolean(state.user && state.apiKey))
  const isSiteAdmin = computed(() => Boolean(isLoggedIn.value && state.serverIsAdmin === true))
  const isRootTgAdmin = computed(() =>
    Boolean(isLoggedIn.value && state.serverIsRootTgAdmin === true)
  )
  const isPrivilegedUser = computed(() =>
    Boolean(isLoggedIn.value && !isSiteAdmin.value && state.serverIsPrivileged === true)
  )
  const canViewMonitor = computed(() => Boolean(isSiteAdmin.value || isPrivilegedUser.value))
  return {
    state,
    isLoggedIn,
    isSiteAdmin,
    isRootTgAdmin,
    isPrivilegedUser,
    canViewMonitor,
    initAuthFromStorage,
    checkAdminSession,
    setApiBase,
    saveApiKey,
    logoutUser,
    refreshProfile,
    refreshBalance,
    refreshBoostStatus,
    resetUserApiKey,
    loginWithEmail,
    registerWithEmail,
    getTelegramLoginUrl,
    getGoogleLoginUrl,
    loginWithTelegramWidget,
    loginWithTelegramMiniApp,
    openAuthPopup,
    openLoginModal,
    closeLoginModal,
    startBindTelegram,
    startBindGoogle,
    consumeOAuthCallback,
    consumeTelegramCallback,
    parseGallery,
    extractGalleryInput,
    adminLogin,
    adminLogout,
    adminGetHealth,
    adminGetUserStats,
    adminGetUser,
    adminSetUserStatus,
    adminSetUserLevel,
    adminSetUserBalance,
    adminGetDefenseMode,
    adminSetDefenseMode,
    adminSignNode,
    adminGetMailConfig,
    adminSendMail,
    adminDeleteMail,
    adminGetRoles,
    adminSaveRole,
    adminDeleteRole,
    adminGetSponsors,
    adminGrantSponsor,
    adminGenRedeemCode,
    adminSweepSponsors,
    adminRevokeSponsor,
    adminDeleteRedeemCode,
    adminGetPartnerBots,
    adminSavePartnerBot,
    adminDeletePartnerBot,
    adminGetNodeBindings,
    adminSuggestNodeId,
    adminSaveNodeBinding,
    adminDeleteNodeBinding,
    adminGetNodeNotifications,
    adminNotifyNodes,
    getMyNodes,
    updateMyNodeOverride,
    sendMyNodeRemoteConfig,
    getPublicStats,
    getDetailedNodeStats,
  }
}
