import {
  JSON_HEADERS,
  ensureManagementSchema,
  getAllowedAdminEmails,
  getAllowedAdminTgIds,
  getAllowedPrivilegedIds,
  getSharedDb,
  verifyAdminByApiKey,
} from '../../../server-lib/admin-auth.js'

// GET /api/admin/roles -> 获取全站管理员与特权成员名单（环境变量兜底 + 共享 D1 热更新）
export async function onRequestGet(context) {
  const { request, env } = context
  const auth = await verifyAdminByApiKey(request, env)
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: JSON_HEADERS,
    })
  }

  const db = getSharedDb(env)
  let dbRoles = []
  if (db) {
    await ensureManagementSchema(db)
    const res = await db
      .prepare('SELECT identifier, role, note, updated_by, updated_at FROM site_roles ORDER BY role ASC, updated_at DESC')
      .all()
    dbRoles = res.results || []
  }

  return new Response(
    JSON.stringify({
      db_enabled: Boolean(db),
      root_admin_tg_ids: Array.from(getAllowedAdminTgIds(env)),
      root_admin_emails: Array.from(getAllowedAdminEmails(env)),
      env_privileged_ids: Array.from(getAllowedPrivilegedIds(env)),
      roles: dbRoles,
    }),
    { status: 200, headers: JSON_HEADERS }
  )
}

// POST /api/admin/roles -> 新增或修改动态角色（支持 TG ID / Google 邮箱 / 内部用户 ID）
export async function onRequestPost(context) {
  const { request, env } = context
  const auth = await verifyAdminByApiKey(request, env)
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: JSON_HEADERS,
    })
  }

  const db = getSharedDb(env)
  if (!db) {
    return new Response(JSON.stringify({ error: '尚未绑定 D1 数据库 (ANALYTICS_DB)' }), {
      status: 503,
      headers: JSON_HEADERS,
    })
  }

  let body = {}
  try {
    body = await request.json()
  } catch {
    return new Response(JSON.stringify({ error: '无效的 JSON 请求体' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  const rawId = String(body?.identifier || '').trim()
  const role = body?.role === 'admin' ? 'admin' : body?.role === 'privileged' ? 'privileged' : ''
  const note = String(body?.note || '').trim().slice(0, 120)

  if (!rawId || !role) {
    return new Response(JSON.stringify({ error: '请填写有效的标识（TG ID / 邮箱 / 用户 ID）和角色类型' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  const identifier = rawId.includes('@') ? rawId.toLowerCase() : rawId
  const now = Math.floor(Date.now() / 1000)
  const actor = auth.tgId ? `tg:${auth.tgId}` : auth.email ? `email:${auth.email}` : `web:${auth.userId || 'admin'}`

  await ensureManagementSchema(db)
  await db
    .prepare(
      `INSERT INTO site_roles (identifier, role, note, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(identifier) DO UPDATE SET
         role = excluded.role,
         note = excluded.note,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`
    )
    .bind(identifier, role, note || null, actor, now)
    .run()

  return new Response(
    JSON.stringify({ ok: true, item: { identifier, role, note: note || null, updated_by: actor, updated_at: now } }),
    { status: 200, headers: JSON_HEADERS }
  )
}

// DELETE /api/admin/roles?identifier=... -> 移除动态角色（环境变量 Root 兜底不可删）
export async function onRequestDelete(context) {
  const { request, env } = context
  const auth = await verifyAdminByApiKey(request, env)
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: JSON_HEADERS,
    })
  }

  const db = getSharedDb(env)
  if (!db) {
    return new Response(JSON.stringify({ error: '尚未绑定 D1 数据库' }), {
      status: 503,
      headers: JSON_HEADERS,
    })
  }

  const url = new URL(request.url)
  const rawId = (url.searchParams.get('identifier') || '').trim()
  if (!rawId) {
    return new Response(JSON.stringify({ error: '缺少 identifier 参数' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  const identifier = rawId.includes('@') ? rawId.toLowerCase() : rawId
  if (getAllowedAdminTgIds(env).has(identifier) || getAllowedAdminEmails(env).has(identifier)) {
    return new Response(JSON.stringify({ error: '环境变量 Root 管理员兜底不可通过网页删除' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  await ensureManagementSchema(db)
  await db.prepare('DELETE FROM site_roles WHERE identifier = ?').bind(identifier).run()
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: JSON_HEADERS })
}
