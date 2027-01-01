export const DEFAULT_API_BASE = 'https://api.archive-at-home.org'

export const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
}

// 轻量内存缓存，减少重复校验 /api/v1/me 的延迟
const adminAuthCache = new Map()
const CACHE_TTL_MS = 60 * 1000

export function getApiBase(env) {
  return String(env?.AAH_API_BASE || DEFAULT_API_BASE).trim().replace(/\/+$/, '')
}

export function parseIdSet(raw) {
  if (!raw || typeof raw !== 'string') return new Set()
  const list = raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  return new Set(list)
}

export function getAllowedAdminTgIds(env) {
  return parseIdSet(env?.ADMIN_TG_IDS)
}

export function getAllowedPrivilegedIds(env) {
  return parseIdSet(env?.PRIVILEGED_TG_IDS)
}

export async function verifyAccessByApiKey(request, env, options = {}) {
  const allowPrivileged = Boolean(options?.allowPrivileged)
  const authHeader = request.headers.get('authorization') || ''
  const match = authHeader.match(/^Bearer\s+(.+)$/i)
  if (!match) {
    return { ok: false, status: 401, role: 'guest', isAdmin: false, isPrivileged: false, error: '未登录，仅限授权账号访问' }
  }
  const token = match[1].trim()
  if (!token) {
    return { ok: false, status: 401, role: 'guest', isAdmin: false, isPrivileged: false, error: '缺少认证凭据' }
  }

  const adminIds = getAllowedAdminTgIds(env)
  const privilegedIds = getAllowedPrivilegedIds(env)
  const cacheKey = `${token}|a:${Array.from(adminIds).sort().join(',')}|p:${Array.from(privilegedIds).sort().join(',')}`
  const cached = adminAuthCache.get(cacheKey)

  let baseIdentity = null
  if (cached && cached.exp > Date.now()) {
    baseIdentity = cached.result
  } else {
    const apiBase = getApiBase(env)
    try {
      const meRes = await fetch(`${apiBase}/api/v1/me`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      })

      if (!meRes.ok) {
        return { ok: false, status: 401, role: 'guest', isAdmin: false, isPrivileged: false, error: '用户登录状态已失效，请重新登录' }
      }

      const profile = await meRes.json()
      const tgId = profile?.user?.telegram_id != null ? String(profile.user.telegram_id) : ''
      const userId = profile?.user?.id != null ? String(profile.user.id) : ''

      if (tgId && adminIds.has(tgId)) {
        baseIdentity = { role: 'admin', isAdmin: true, isPrivileged: false, tgId, userId, user: profile.user }
        adminAuthCache.set(cacheKey, { exp: Date.now() + CACHE_TTL_MS, result: baseIdentity })
      } else if ((tgId && privilegedIds.has(tgId)) || (userId && privilegedIds.has(userId))) {
        baseIdentity = { role: 'privileged', isAdmin: false, isPrivileged: true, tgId, userId, user: profile.user }
        adminAuthCache.set(cacheKey, { exp: Date.now() + CACHE_TTL_MS, result: baseIdentity })
      } else {
        baseIdentity = { role: 'user', isAdmin: false, isPrivileged: false, tgId, userId, user: profile.user }
        adminAuthCache.set(cacheKey, { exp: Date.now() + 15000, result: baseIdentity })
      }
    } catch {
      return { ok: false, status: 502, role: 'guest', isAdmin: false, isPrivileged: false, error: '无法连接主站后端校验账号身份' }
    }
  }

  if (baseIdentity.role === 'admin') {
    return { ok: true, status: 200, ...baseIdentity }
  }

  if (baseIdentity.role === 'privileged') {
    if (allowPrivileged) {
      return { ok: true, status: 200, ...baseIdentity }
    }
    return {
      ok: false,
      status: 403,
      ...baseIdentity,
      error: '当前账号为特权用户，仅限访问访客统计与在线节点状态，无法执行此管理操作',
    }
  }

  return {
    ok: false,
    status: 403,
    ...baseIdentity,
    error: allowPrivileged ? '当前账号不在管理员或特权用户白名单中' : '当前账号不在管理员白名单中',
  }
}

export async function verifyAdminByApiKey(request, env) {
  return await verifyAccessByApiKey(request, env, { allowPrivileged: false })
}
