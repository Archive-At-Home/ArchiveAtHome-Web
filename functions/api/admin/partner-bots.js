import {
  JSON_HEADERS,
  ensureManagementSchema,
  getSharedDb,
  verifyAdminByApiKey,
} from '../../../server-lib/admin-auth.js'

function buildBackendPartnerConfig(bots) {
  return bots
    .filter((b) => Number(b.enabled) === 1)
    .map((b) => ({
      client_id: b.client_id,
      client_secret: b.client_secret,
      bot_username: b.bot_username,
      tier: b.tier || 'verified',
      gp_multiplier: Number(b.gp_multiplier ?? 1),
      quota_multiplier: Number(b.quota_multiplier ?? 1),
      prefer_node_id: b.prefer_node_id || '',
      allow_preview_check: Number(b.allow_preview_check) === 1,
    }))
}

// GET /api/admin/partner-bots -> 仅限 CF 固定超管（ADMIN_TG_IDS）查看全部官方认证第三方 Bot
export async function onRequestGet(context) {
  const { request, env } = context
  const auth = await verifyAdminByApiKey(request, env)
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: JSON_HEADERS,
    })
  }
  if (!auth.isRootTgAdmin) {
    return new Response(
      JSON.stringify({ error: '仅限 CF 固定超管（ADMIN_TG_IDS）管理官方认证第三方 Bot' }),
      { status: 403, headers: JSON_HEADERS }
    )
  }

  const db = getSharedDb(env)
  if (!db) {
    return new Response(
      JSON.stringify({ db_enabled: false, bots: [], backend_json: '[]' }),
      { status: 200, headers: JSON_HEADERS }
    )
  }

  await ensureManagementSchema(db)
  const res = await db
    .prepare('SELECT * FROM partner_bots ORDER BY enabled DESC, updated_at DESC')
    .all()
  const bots = res.results || []

  return new Response(
    JSON.stringify({
      db_enabled: true,
      bots,
      backend_json: JSON.stringify(buildBackendPartnerConfig(bots)),
    }),
    { status: 200, headers: JSON_HEADERS }
  )
}

// POST /api/admin/partner-bots -> 仅限 CF 固定超管新增或更新官方认证第三方 Bot（自动签发/轮换 X-Client-Secret，实时同步 D1）
export async function onRequestPost(context) {
  const { request, env } = context
  const auth = await verifyAdminByApiKey(request, env)
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: JSON_HEADERS,
    })
  }
  if (!auth.isRootTgAdmin) {
    return new Response(
      JSON.stringify({ error: '仅限 CF 固定超管（ADMIN_TG_IDS）签发或修改官方认证第三方 Bot' }),
      { status: 403, headers: JSON_HEADERS }
    )
  }

  const db = getSharedDb(env)
  if (!db) {
    return new Response(JSON.stringify({ error: '尚未绑定 D1 数据库' }), {
      status: 503,
      headers: JSON_HEADERS,
    })
  }
  await ensureManagementSchema(db)

  let body = {}
  try {
    body = await request.json()
  } catch {
    return new Response(JSON.stringify({ error: '无效的 JSON 请求体' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  const clientId = String(body?.client_id || '').trim()
  const botUsername = String(body?.bot_username || '').trim().replace(/^@/, '')
  const displayName = String(body?.display_name || botUsername).trim()
  const gpMultiplier = Number(body?.gp_multiplier ?? 1)
  const quotaMultiplier = Number(body?.quota_multiplier ?? 2)
  const preferNodeId = String(body?.prefer_node_id || '').trim()
  const tier = body?.tier === 'partner' ? 'partner' : 'verified'
  const allowPreviewCheck = body?.allow_preview_check === false ? 0 : 1
  const allowOAuthHandoff = body?.allow_oauth_handoff === false ? 0 : 1
  const enabled = body?.enabled === false ? 0 : 1
  const rotateSecret = Boolean(body?.rotate_secret)
  const note = String(body?.note || '').trim().slice(0, 160)

  if (!clientId || !botUsername) {
    return new Response(JSON.stringify({ error: 'client_id 与 Bot 用户名不能为空' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }
  if (!Number.isFinite(gpMultiplier) || gpMultiplier < 0 || !Number.isFinite(quotaMultiplier) || quotaMultiplier <= 0) {
    return new Response(JSON.stringify({ error: 'GP 倍率必须 ≥ 0，配额倍率必须 > 0' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  const existing = await db
    .prepare('SELECT client_secret, created_at FROM partner_bots WHERE client_id = ?')
    .bind(clientId)
    .first()

  const now = Math.floor(Date.now() / 1000)
  const secret =
    !existing || rotateSecret
      ? 'aahp_' + crypto.randomUUID().replace(/-/g, '')
      : existing.client_secret
  const createdAt = existing?.created_at || now

  await db
    .prepare(
      `INSERT INTO partner_bots
       (client_id, bot_username, display_name, client_secret, tier, gp_multiplier, quota_multiplier, prefer_node_id, allow_preview_check, allow_oauth_handoff, enabled, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(client_id) DO UPDATE SET
         bot_username = excluded.bot_username,
         display_name = excluded.display_name,
         client_secret = excluded.client_secret,
         tier = excluded.tier,
         gp_multiplier = excluded.gp_multiplier,
         quota_multiplier = excluded.quota_multiplier,
         prefer_node_id = excluded.prefer_node_id,
         allow_preview_check = excluded.allow_preview_check,
         allow_oauth_handoff = excluded.allow_oauth_handoff,
         enabled = excluded.enabled,
         note = excluded.note,
         updated_at = excluded.updated_at`
    )
    .bind(
      clientId,
      botUsername,
      displayName,
      secret,
      tier,
      gpMultiplier,
      quotaMultiplier,
      preferNodeId || null,
      allowPreviewCheck,
      allowOAuthHandoff,
      enabled,
      note || null,
      createdAt,
      now
    )
    .run()

  return new Response(
    JSON.stringify({
      ok: true,
      bot: {
        client_id: clientId,
        bot_username: botUsername,
        display_name: displayName,
        client_secret: secret,
        tier,
        gp_multiplier: gpMultiplier,
        quota_multiplier: quotaMultiplier,
        prefer_node_id: preferNodeId || null,
        allow_preview_check: allowPreviewCheck,
        allow_oauth_handoff: allowOAuthHandoff,
        enabled,
        note: note || null,
        created_at: createdAt,
        updated_at: now,
      },
    }),
    { status: 200, headers: JSON_HEADERS }
  )
}

// DELETE /api/admin/partner-bots?client_id=...（仅限 CF 固定超管）
export async function onRequestDelete(context) {
  const { request, env } = context
  const auth = await verifyAdminByApiKey(request, env)
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: JSON_HEADERS,
    })
  }
  if (!auth.isRootTgAdmin) {
    return new Response(
      JSON.stringify({ error: '仅限 CF 固定超管（ADMIN_TG_IDS）移除官方认证第三方 Bot' }),
      { status: 403, headers: JSON_HEADERS }
    )
  }

  const db = getSharedDb(env)
  if (!db) {
    return new Response(JSON.stringify({ error: '尚未绑定 D1 数据库' }), {
      status: 503,
      headers: JSON_HEADERS,
    })
  }
  await ensureManagementSchema(db)

  const url = new URL(request.url)
  const clientId = (url.searchParams.get('client_id') || '').trim()
  if (!clientId) {
    return new Response(JSON.stringify({ error: '缺少 client_id 参数' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  await db.prepare('DELETE FROM partner_bots WHERE client_id = ?').bind(clientId).run()
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: JSON_HEADERS })
}
