export const DEFAULT_API_BASE = 'https://api.archive-at-home.org'

export const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
}

// 仅缓存 /api/v1/me 用户资料 60 秒；角色判定实时读环境变量 + 共享 D1 site_roles，确保 Bot/网页改完 1 秒生效
const profileCache = new Map()
const PROFILE_CACHE_TTL_MS = 60 * 1000

let rolesSchemaReady = false

export function getApiBase(env) {
  return String(env?.AAH_API_BASE || DEFAULT_API_BASE).trim().replace(/\/+$/, '')
}

export function getSharedDb(env) {
  return env?.ANALYTICS_DB || env?.MAIL_DB || null
}

export function parseIdSet(raw, lowercase = false) {
  if (!raw || typeof raw !== 'string') return new Set()
  const list = raw
    .split(/[\s,;]+/)
    .map((s) => (lowercase ? s.trim().toLowerCase() : s.trim()))
    .filter(Boolean)
  return new Set(list)
}

export function getAllowedAdminTgIds(env) {
  return parseIdSet(env?.ADMIN_TG_IDS, false)
}

export function getAllowedAdminEmails(env) {
  return parseIdSet(env?.ADMIN_EMAILS, true)
}

export function getAllowedPrivilegedIds(env) {
  return parseIdSet(env?.PRIVILEGED_TG_IDS, false)
}

export async function ensureManagementSchema(db) {
  if (!db || rolesSchemaReady) return
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS site_roles (
        identifier TEXT PRIMARY KEY,
        role TEXT NOT NULL,
        note TEXT,
        updated_by TEXT,
        updated_at INTEGER NOT NULL
      )`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS sponsors (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        tg_id TEXT,
        level INTEGER NOT NULL DEFAULT 1,
        expires_at INTEGER,
        status TEXT NOT NULL DEFAULT 'active',
        note TEXT,
        granted_by TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_sponsors_active_exp ON sponsors (status, expires_at)`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_sponsors_user ON sponsors (user_id)`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS redeem_codes (
        code TEXT PRIMARY KEY,
        level INTEGER NOT NULL DEFAULT 1,
        duration_days INTEGER NOT NULL DEFAULT 30,
        max_uses INTEGER NOT NULL DEFAULT 1,
        used_count INTEGER NOT NULL DEFAULT 0,
        note TEXT,
        created_by TEXT,
        created_at INTEGER NOT NULL
      )`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS partner_bots (
        client_id TEXT PRIMARY KEY,
        bot_username TEXT NOT NULL,
        display_name TEXT NOT NULL,
        client_secret TEXT NOT NULL,
        tier TEXT NOT NULL DEFAULT 'verified',
        gp_multiplier REAL NOT NULL DEFAULT 1.0,
        quota_multiplier REAL NOT NULL DEFAULT 2.0,
        prefer_node_id TEXT,
        allow_preview_check INTEGER NOT NULL DEFAULT 1,
        allow_oauth_handoff INTEGER NOT NULL DEFAULT 1,
        enabled INTEGER NOT NULL DEFAULT 1,
        note TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS tg_user_directory (
        tg_user_id TEXT PRIMARY KEY,
        username TEXT,
        display_name TEXT,
        updated_at INTEGER NOT NULL
      )`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_tg_user_dir_username ON tg_user_directory (LOWER(username))`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS node_bindings (
        node_id TEXT PRIMARY KEY,
        owner_tg_id TEXT NOT NULL,
        owner_username TEXT,
        owner_name TEXT,
        note TEXT,
        delivery_status TEXT NOT NULL DEFAULT 'none',
        pending_signature TEXT,
        pending_auth_token TEXT,
        pending_config_yaml TEXT,
        delivered_at INTEGER,
        created_by TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_node_bindings_owner ON node_bindings (owner_tg_id)`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_node_bindings_pending ON node_bindings (owner_tg_id, delivery_status)`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS node_notifications (
        id TEXT PRIMARY KEY,
        node_id TEXT NOT NULL,
        owner_tg_id TEXT NOT NULL,
        title TEXT,
        message TEXT NOT NULL,
        include_release_btn INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending',
        error_message TEXT,
        sent_by TEXT,
        created_at INTEGER NOT NULL,
        delivered_at INTEGER
      )`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_node_notifications_owner_status ON node_notifications (owner_tg_id, status)`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_node_notifications_time ON node_notifications (created_at DESC)`
    ),
  ])
  rolesSchemaReady = true
}

async function resolveD1Role(db, candidates) {
  if (!db || !candidates.length) return null
  try {
    await ensureManagementSchema(db)
    const placeholders = candidates.map(() => '?').join(', ')
    const res = await db
      .prepare(`SELECT role FROM site_roles WHERE identifier IN (${placeholders})`)
      .bind(...candidates)
      .all()
    const roles = (res.results || []).map((r) => r.role)
    if (roles.includes('admin')) return 'admin'
    if (roles.includes('privileged')) return 'privileged'
    return null
  } catch {
    return null
  }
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

  let profile = null
  const cached = profileCache.get(token)
  if (cached && cached.exp > Date.now()) {
    profile = cached.profile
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
      profile = await meRes.json()
      profileCache.set(token, { exp: Date.now() + PROFILE_CACHE_TTL_MS, profile })
    } catch {
      return { ok: false, status: 502, role: 'guest', isAdmin: false, isPrivileged: false, error: '无法连接主站后端校验账号身份' }
    }
  }

  const tgId = profile?.user?.telegram_id != null ? String(profile.user.telegram_id) : ''
  const userId = profile?.user?.id != null ? String(profile.user.id) : ''
  const email = profile?.user?.email ? String(profile.user.email).trim().toLowerCase() : ''

  const adminTgIds = getAllowedAdminTgIds(env)
  const adminEmails = getAllowedAdminEmails(env)
  const privilegedEnvIds = getAllowedPrivilegedIds(env)
  const privilegedEnvLower = parseIdSet(env?.PRIVILEGED_TG_IDS, true)

  let role = 'user'
  let isNodeOwner = false
  const isRootTgAdmin = Boolean(tgId && adminTgIds.has(tgId))
  if (isRootTgAdmin || (email && adminEmails.has(email))) {
    role = 'admin'
  } else {
    const candidates = [tgId, userId, email].filter(Boolean)
    const dbRole = await resolveD1Role(getSharedDb(env), candidates)
    if (dbRole === 'admin') {
      role = 'admin'
    } else if (
      dbRole === 'privileged' ||
      (tgId && privilegedEnvIds.has(tgId)) ||
      (userId && privilegedEnvIds.has(userId)) ||
      (email && privilegedEnvLower.has(email))
    ) {
      role = 'privileged'
    } else if (tgId) {
      const db = getSharedDb(env)
      if (db) {
        try {
          await ensureManagementSchema(db)
          const owned = await db
            .prepare('SELECT 1 AS ok FROM node_bindings WHERE owner_tg_id = ? LIMIT 1')
            .bind(tgId)
            .first()
          if (owned?.ok) {
            role = 'node_owner'
            isNodeOwner = true
          }
        } catch {
          // ignore
        }
      }
    }
  }

  const roleTier = isRootTgAdmin ? 'root_admin' : role
  const identity = {
    role,
    roleTier,
    isAdmin: role === 'admin',
    isRootTgAdmin,
    isPrivileged: role === 'privileged' || role === 'node_owner',
    isNodeOwner,
    tgId,
    userId,
    email,
    user: profile?.user,
  }

  if (role === 'admin') {
    return { ok: true, status: 200, ...identity }
  }

  if (role === 'privileged' || role === 'node_owner') {
    if (allowPrivileged) {
      return { ok: true, status: 200, ...identity }
    }
    return {
      ok: false,
      status: 403,
      ...identity,
      error:
        role === 'node_owner'
          ? '当前账号为节点拥有者，仅限访问节点统计明细与在线节点状态，无法执行管理员操作'
          : '当前账号为特权用户，仅限访问详细统计与在线节点状态，无法执行此管理操作',
    }
  }

  return {
    ok: false,
    status: 403,
    ...identity,
    error: allowPrivileged ? '当前账号不在节点拥有者、特权用户或管理员权限组中' : '当前账号不在管理员白名单中',
  }
}

export async function verifyAdminByApiKey(request, env) {
  return await verifyAccessByApiKey(request, env, { allowPrivileged: false })
}
