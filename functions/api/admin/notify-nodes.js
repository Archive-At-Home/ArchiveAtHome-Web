import {
  JSON_HEADERS,
  ensureManagementSchema,
  getSharedDb,
  verifyAdminByApiKey,
} from '../../../server-lib/admin-auth.js'

// GET /api/admin/notify-nodes -> 严格仅限 CF 环境变量 ADMIN_TG_IDS 超级管理员查看节点通知发送记录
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
      JSON.stringify({
        error: '仅限 Cloudflare 环境变量 ADMIN_TG_IDS 中的超级管理员访问节点通知功能',
      }),
      { status: 403, headers: JSON_HEADERS }
    )
  }

  const botConnected = Boolean(env?.ACCOUNT_BOT || String(env?.ACCOUNT_BOT_URL || '').trim())
  const db = getSharedDb(env)
  if (!db) {
    return new Response(
      JSON.stringify({
        ok: true,
        db_enabled: false,
        bot_connected: botConnected,
        notifications: [],
      }),
      { status: 200, headers: JSON_HEADERS }
    )
  }

  await ensureManagementSchema(db)
  const res = await db
    .prepare(
      `SELECT id, node_id, owner_tg_id, title, message, include_release_btn, status, error_message, sent_by, created_at, delivered_at
       FROM node_notifications
       ORDER BY created_at DESC
       LIMIT 30`
    )
    .all()

  return new Response(
    JSON.stringify({
      ok: true,
      db_enabled: true,
      bot_connected: botConnected,
      notifications: res.results || [],
    }),
    { status: 200, headers: JSON_HEADERS }
  )
}

// POST /api/admin/notify-nodes -> 严格仅限 CF 超级管理员，经由 @ArchiveAtHome_Loginbot (Service Binding) 向所选节点主发消息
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
      JSON.stringify({
        error: '仅限 Cloudflare 环境变量 ADMIN_TG_IDS 中的超级管理员向节点主发送通知',
      }),
      { status: 403, headers: JSON_HEADERS }
    )
  }

  const adminToken = String(env?.ADMIN_TOKEN || '').trim()
  if (!adminToken) {
    return new Response(
      JSON.stringify({ error: '尚未配置 ADMIN_TOKEN，无法联动登录 Bot 发送通知' }),
      { status: 503, headers: JSON_HEADERS }
    )
  }

  const hasBinding = Boolean(env?.ACCOUNT_BOT && typeof env.ACCOUNT_BOT.fetch === 'function')
  const fallbackUrl = String(env?.ACCOUNT_BOT_URL || '').trim().replace(/\/+$/, '')
  if (!hasBinding && !fallbackUrl) {
    return new Response(
      JSON.stringify({
        code: 'ACCOUNT_BOT_NOT_BOUND',
        error: '尚未在 Cloudflare Pages 中绑定 ACCOUNT_BOT 服务（或配置 ACCOUNT_BOT_URL）',
      }),
      { status: 503, headers: JSON_HEADERS }
    )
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

  const nodeIds = Array.isArray(body?.node_ids)
    ? body.node_ids.map((x) => String(x || '').trim()).filter(Boolean)
    : []
  const message = String(body?.message || '').trim()
  const title = body?.title ? String(body.title).trim().slice(0, 120) : ''
  const includeReleaseBtn = Boolean(body?.include_release_btn)

  if (!nodeIds.length) {
    return new Response(JSON.stringify({ error: '请至少选择一个已绑定节点' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }
  if (!message) {
    return new Response(JSON.stringify({ error: '通知内容不能为空' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  const actor = auth.tgId ? `tg:${auth.tgId}` : `web:${auth.userId || 'root-admin'}`
  const payload = JSON.stringify({
    node_ids: nodeIds,
    title: title || undefined,
    message: message.slice(0, 2000),
    include_release_btn: includeReleaseBtn,
    sent_by: actor,
  })

  try {
    const reqInit = {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: payload,
    }

    const botRes = hasBinding
      ? await env.ACCOUNT_BOT.fetch('https://aah-account-bot.internal/internal/notify-nodes', reqInit)
      : await fetch(`${fallbackUrl}/internal/notify-nodes`, reqInit)

    const text = await botRes.text()
    return new Response(text, {
      status: botRes.status,
      headers: JSON_HEADERS,
    })
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err?.message || '无法连接到登录 Bot (aah-account-bot) 发送通知',
      }),
      { status: 502, headers: JSON_HEADERS }
    )
  }
}
