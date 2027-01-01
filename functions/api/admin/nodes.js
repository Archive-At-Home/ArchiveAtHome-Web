import {
  JSON_HEADERS,
  ensureManagementSchema,
  getAllowedAdminTgIds,
  getSharedDb,
  verifyAccessByApiKey,
  verifyAdminByApiKey,
} from '../../../server-lib/admin-auth.js'

function sanitizeSlug(raw) {
  if (!raw) return ''
  return String(raw)
    .trim()
    .replace(/^@/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
}

async function generateAvailableNodeId(db, ownerTgId, ownerUsername) {
  const slug = sanitizeSlug(ownerUsername) || String(ownerTgId).trim()
  const base = `node-${slug}`
  const existing = await db
    .prepare('SELECT node_id FROM node_bindings WHERE node_id = ? OR node_id LIKE ?')
    .bind(base, `${base}-%`)
    .all()
  const used = new Set((existing.results || []).map((r) => String(r.node_id).toLowerCase()))
  if (!used.has(base.toLowerCase())) return base
  for (let i = 2; i <= 99; i++) {
    const candidate = `${base}-${i}`
    if (!used.has(candidate.toLowerCase())) return candidate
  }
  return `${base}-${crypto.randomUUID().slice(0, 4)}`
}

async function ensurePrivilegedIfNotAdmin(db, env, ownerTgId, note, actor) {
  const idStr = String(ownerTgId).trim()
  if (getAllowedAdminTgIds(env).has(idStr)) return 'already_admin'
  const existing = await db
    .prepare('SELECT role FROM site_roles WHERE identifier = ? LIMIT 1')
    .bind(idStr)
    .first()
  if (existing?.role === 'admin') return 'already_admin'
  const now = Math.floor(Date.now() / 1000)
  await db
    .prepare(
      `INSERT INTO site_roles (identifier, role, note, updated_by, updated_at)
       VALUES (?, 'privileged', ?, ?, ?)
       ON CONFLICT(identifier) DO UPDATE SET
         role = 'privileged',
         note = excluded.note,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`
    )
    .bind(idStr, note, actor, now)
    .run()
  return 'promoted'
}

// GET /api/admin/nodes -> 节点绑定台账（管理员看完整字段；特权成员仅看节点备注与昵称，用于在线节点卡片展示）
export async function onRequestGet(context) {
  const { request, env } = context
  const auth = await verifyAccessByApiKey(request, env, { allowPrivileged: true })
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: JSON_HEADERS,
    })
  }

  const db = getSharedDb(env)
  if (!db) {
    return new Response(JSON.stringify({ db_enabled: false, nodes: [] }), {
      status: 200,
      headers: JSON_HEADERS,
    })
  }

  await ensureManagementSchema(db)
  const res = await db
    .prepare(
      `SELECT node_id, owner_tg_id, owner_username, owner_name, note, delivery_status, delivered_at, created_by, created_at, updated_at
       FROM node_bindings
       ORDER BY updated_at DESC`
    )
    .all()

  const rows = (res.results || []).map((r) =>
    auth.isAdmin
      ? r
      : {
          node_id: r.node_id,
          note: r.note,
          owner_name: r.owner_name,
        }
  )

  return new Response(
    JSON.stringify({
      db_enabled: true,
      nodes: rows,
    }),
    { status: 200, headers: JSON_HEADERS }
  )
}

// POST /api/admin/nodes -> 绑定节点到 TG ID、自动生成可用 node_id、自动提权特权成员、可选挂起待 @ArchiveAtHome_Loginbot 自动投递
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
    return new Response(JSON.stringify({ error: '尚未绑定共享 D1 数据库 (ANALYTICS_DB)' }), {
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

  await ensureManagementSchema(db)

  let ownerTgId = String(body?.owner_tg_id || '').trim()
  let ownerUsername = String(body?.owner_username || '').trim().replace(/^@/, '') || null
  let ownerName = String(body?.owner_name || '').trim() || null

  // 允许在 owner_tg_id 框里直接填 @username，自动从共享 D1 目录反查
  if (ownerTgId.startsWith('@')) {
    const cleanU = ownerTgId.slice(1).toLowerCase()
    const found = await db
      .prepare('SELECT tg_user_id, username, display_name FROM tg_user_directory WHERE LOWER(username) = ? ORDER BY updated_at DESC LIMIT 1')
      .bind(cleanU)
      .first()
    if (!found?.tg_user_id) {
      return new Response(
        JSON.stringify({
          error: `未在 Bot 用户目录中找到 @${cleanU}（对方尚未与 @ArchiveAtHome_Loginbot 互动），请直接填写数字 TG ID，或在 Bot 里转发对方消息回复 /issue。`,
        }),
        { status: 404, headers: JSON_HEADERS }
      )
    }
    ownerTgId = String(found.tg_user_id)
    ownerUsername = ownerUsername || found.username || cleanU
    ownerName = ownerName || found.display_name || null
  } else if (/^\d{5,15}$/.test(ownerTgId)) {
    const found = await db
      .prepare('SELECT username, display_name FROM tg_user_directory WHERE tg_user_id = ? LIMIT 1')
      .bind(ownerTgId)
      .first()
    if (found) {
      ownerUsername = ownerUsername || found.username || null
      ownerName = ownerName || found.display_name || null
    }
  }

  if (!/^\d{5,15}$/.test(ownerTgId)) {
    return new Response(
      JSON.stringify({ error: '请填写有效的数字 Telegram ID（或已在 Bot 目录登记过的 @username）' }),
      { status: 400, headers: JSON_HEADERS }
    )
  }

  // 仅请求自动生成可用 node_id（用于前端离线签名前先分配不冲突的 ID）
  if (body?.action === 'suggest_id') {
    const suggestedId = await generateAvailableNodeId(db, ownerTgId, ownerUsername)
    return new Response(
      JSON.stringify({
        ok: true,
        node_id: suggestedId,
        owner_tg_id: ownerTgId,
        owner_username: ownerUsername,
        owner_name: ownerName,
      }),
      { status: 200, headers: JSON_HEADERS }
    )
  }

  const rawNodeId = String(body?.node_id || '').trim()
  if (rawNodeId.includes(':')) {
    return new Response(JSON.stringify({ error: 'Node ID 不能包含冒号 (:)' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }
  const nodeId = rawNodeId || (await generateAvailableNodeId(db, ownerTgId, ownerUsername))
  const note =
    String(body?.note || '').trim().slice(0, 120) ||
    ownerName ||
    (ownerUsername ? `@${ownerUsername}` : `TG ${ownerTgId}`)

  const queueForBot = Boolean(body?.queue_for_bot && body?.pending_config_yaml && body?.pending_signature)
  const autoPrivilege = body?.auto_privilege !== false
  const actor = auth.tgId ? `tg:${auth.tgId}` : auth.email ? `email:${auth.email}` : `web:${auth.userId || 'admin'}`
  const now = Math.floor(Date.now() / 1000)

  await db
    .prepare(
      `INSERT INTO node_bindings
       (node_id, owner_tg_id, owner_username, owner_name, note, delivery_status, pending_signature, pending_auth_token, pending_config_yaml, delivered_at, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)
       ON CONFLICT(node_id) DO UPDATE SET
         owner_tg_id = excluded.owner_tg_id,
         owner_username = COALESCE(excluded.owner_username, node_bindings.owner_username),
         owner_name = COALESCE(excluded.owner_name, node_bindings.owner_name),
         note = excluded.note,
         delivery_status = excluded.delivery_status,
         pending_signature = excluded.pending_signature,
         pending_auth_token = excluded.pending_auth_token,
         pending_config_yaml = excluded.pending_config_yaml,
         updated_at = excluded.updated_at`
    )
    .bind(
      nodeId,
      ownerTgId,
      ownerUsername,
      ownerName,
      note,
      queueForBot ? 'pending' : 'none',
      queueForBot ? String(body.pending_signature) : null,
      queueForBot ? String(body.pending_auth_token || `${nodeId}:${body.pending_signature}`) : null,
      queueForBot ? String(body.pending_config_yaml) : null,
      actor,
      now,
      now
    )
    .run()

  let privilegeResult = 'skipped'
  if (autoPrivilege) {
    privilegeResult = await ensurePrivilegedIfNotAdmin(
      db,
      env,
      ownerTgId,
      `节点提供者 · ${note} (${nodeId})`,
      actor
    )
  }

  return new Response(
    JSON.stringify({
      ok: true,
      node: {
        node_id: nodeId,
        owner_tg_id: ownerTgId,
        owner_username: ownerUsername,
        owner_name: ownerName,
        note,
        delivery_status: queueForBot ? 'pending' : 'none',
        created_by: actor,
        updated_at: now,
      },
      privilege: privilegeResult,
      claim_link: 'https://t.me/ArchiveAtHome_Loginbot?start=claim_node',
    }),
    { status: 200, headers: JSON_HEADERS }
  )
}

// DELETE /api/admin/nodes?node_id=...&revoke_privilege=1 -> 解绑节点并可选回收特权成员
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
    return new Response(JSON.stringify({ error: '尚未绑定共享 D1 数据库' }), {
      status: 503,
      headers: JSON_HEADERS,
    })
  }

  const url = new URL(request.url)
  const nodeId = (url.searchParams.get('node_id') || '').trim()
  const revokePriv = url.searchParams.get('revoke_privilege') === '1'
  if (!nodeId) {
    return new Response(JSON.stringify({ error: '缺少 node_id 参数' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  await ensureManagementSchema(db)
  const row = await db
    .prepare('SELECT node_id, owner_tg_id FROM node_bindings WHERE node_id = ? LIMIT 1')
    .bind(nodeId)
    .first()
  if (!row) {
    return new Response(JSON.stringify({ error: '未找到该节点绑定记录' }), {
      status: 404,
      headers: JSON_HEADERS,
    })
  }

  await db.prepare('DELETE FROM node_bindings WHERE node_id = ?').bind(nodeId).run()

  let revoked = false
  if (revokePriv && row.owner_tg_id) {
    const cnt = await db
      .prepare('SELECT COUNT(*) AS c FROM node_bindings WHERE owner_tg_id = ?')
      .bind(row.owner_tg_id)
      .first()
    if (Number(cnt?.c || 0) === 0 && !getAllowedAdminTgIds(env).has(String(row.owner_tg_id))) {
      const existingRole = await db
        .prepare('SELECT role FROM site_roles WHERE identifier = ? LIMIT 1')
        .bind(String(row.owner_tg_id))
        .first()
      if (existingRole?.role === 'privileged') {
        await db.prepare('DELETE FROM site_roles WHERE identifier = ?').bind(String(row.owner_tg_id)).run()
        revoked = true
      }
    }
  }

  return new Response(JSON.stringify({ ok: true, revoked_privilege: revoked }), {
    status: 200,
    headers: JSON_HEADERS,
  })
}
