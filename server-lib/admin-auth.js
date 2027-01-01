export const DEFAULT_API_BASE = 'https://api.archive-at-home.org'
export const DEFAULT_ADMIN_TG_IDS = ['8282768277']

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

export function getAllowedAdminTgIds(env) {
  const raw = env?.ADMIN_TG_IDS
  if (!raw || typeof raw !== 'string') return new Set(DEFAULT_ADMIN_TG_IDS)
  const list = raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  return new Set(list.length ? list : DEFAULT_ADMIN_TG_IDS)
}

export async function verifyAdminByApiKey(request, env) {
  const authHeader = request.headers.get('authorization') || ''
  const match = authHeader.match(/^Bearer\s+(.+)$/i)
  if (!match) {
    return { ok: false, status: 401, error: '未登录，仅限管理员访问' }
  }
  const token = match[1].trim()
  if (!token) {
    return { ok: false, status: 401, error: '缺少认证凭据' }
  }

  const allowedIds = getAllowedAdminTgIds(env)
  const cacheKey = `${token}|${Array.from(allowedIds).sort().join(',')}`
  const cached = adminAuthCache.get(cacheKey)
  if (cached && cached.exp > Date.now()) {
    return cached.result
  }

  const apiBase = getApiBase(env)

  try {
    const meRes = await fetch(`${apiBase}/api/v1/me`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    })

    if (!meRes.ok) {
      return { ok: false, status: 401, error: '用户登录状态已失效，请重新登录' }
    }

    const profile = await meRes.json()
    const tgId = profile?.user?.telegram_id != null ? String(profile.user.telegram_id) : ''

    if (tgId && allowedIds.has(tgId)) {
      const result = {
        ok: true,
        status: 200,
        tgId,
        user: profile.user,
      }
      adminAuthCache.set(cacheKey, { exp: Date.now() + CACHE_TTL_MS, result })
      return result
    }

    const denied = {
      ok: false,
      status: 403,
      tgId,
      error: '当前账号不在管理员白名单中',
    }
    adminAuthCache.set(cacheKey, { exp: Date.now() + 15000, result: denied })
    return denied
  } catch {
    return { ok: false, status: 502, error: '无法连接主站后端校验管理员身份' }
  }
}
