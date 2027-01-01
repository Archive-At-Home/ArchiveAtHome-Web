import {
  JSON_HEADERS,
  ensureManagementSchema,
  getApiBase,
  getSharedDb,
} from '../../server-lib/admin-auth.js'

async function verifyLoggedInUser(request, env) {
  const authHeader = request.headers.get('authorization') || ''
  const match = authHeader.match(/^Bearer\s+(.+)$/i)
  if (!match || !match[1].trim()) {
    return { ok: false, status: 401, error: '请先登录后再管理自己的节点' }
  }
  const token = match[1].trim()
  const apiBase = getApiBase(env)
  try {
    const res = await fetch(`${apiBase}/api/v1/me`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) {
      return { ok: false, status: 401, error: '登录凭据无效或已过期，请重新登录' }
    }
    const profile = await res.json()
    const tgId = profile?.user?.telegram_id ? String(profile.user.telegram_id).trim() : ''
    if (!tgId) {
      return { ok: false, status: 403, error: '当前账号尚未绑定 Telegram，无法校验节点归属权' }
    }
    return { ok: true, tgId, userId: String(profile?.user?.id || ''), profile }
  } catch {
    return { ok: false, status: 502, error: '无法连接后端验证身份，请稍后重试' }
  }
}

async function assertStrictNodeOwner(db, nodeId, callerTgId) {
  await ensureManagementSchema(db)
  const row = await db
    .prepare('SELECT node_id, owner_tg_id, note FROM node_bindings WHERE node_id = ? LIMIT 1')
    .bind(nodeId)
    .first()
  // 严格归属权校验：绝不对管理员开放任何旁路！
  if (!row || String(row.owner_tg_id).trim() !== String(callerTgId).trim()) {
    return {
      ok: false,
      status: 403,
      error: '仅限该节点绑定的拥有者本人修改参数，管理员亦无权代改他人节点',
    }
  }
  return { ok: true, binding: row }
}

// GET /api/my-nodes -> 仅返回当前登录用户本人绑定的节点及其在线状态与调度覆盖参数
export async function onRequestGet(context) {
  const { request, env } = context
  const auth = await verifyLoggedInUser(request, env)
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: JSON_HEADERS,
    })
  }

  const db = getSharedDb(env)
  if (!db) {
    return new Response(JSON.stringify({ db_enabled: false, nodes: [], control_supported: false }), {
      status: 200,
      headers: JSON_HEADERS,
    })
  }

  await ensureManagementSchema(db)
  const res = await db
    .prepare(
      `SELECT node_id, owner_tg_id, owner_username, owner_name, note, delivery_status, delivered_at, updated_at
       FROM node_bindings
       WHERE owner_tg_id = ?
       ORDER BY updated_at DESC`
    )
    .bind(auth.tgId)
    .all()

  const bindings = res.results || []
  if (!bindings.length) {
    return new Response(
      JSON.stringify({ db_enabled: true, nodes: [], control_supported: true }),
      { status: 200, headers: JSON_HEADERS }
    )
  }

  const adminToken = String(env?.ADMIN_TOKEN || '').trim()
  const apiBase = getApiBase(env)
  let controlSupported = true
  let healthFallbackMap = null

  const enriched = await Promise.all(
    bindings.map(async (b) => {
      if (!adminToken) {
        return { ...b, online: false, info: null, override: null, today_gp: 0 }
      }
      try {
        const ctrlRes = await fetch(
          `${apiBase}/api/v1/admin/nodes/${encodeURIComponent(b.node_id)}/control`,
          { method: 'GET', headers: { Authorization: `Bearer ${adminToken}` } }
        )
        if (ctrlRes.ok) {
          const ctrl = await ctrlRes.json()
          return {
            ...b,
            online: Boolean(ctrl.online),
            info: ctrl.info || null,
            override: ctrl.override || null,
            today_gp: Number(ctrl.today_gp || 0),
          }
        }
        if (ctrlRes.status === 404) {
          controlSupported = false
        }
      } catch {
        // fall through to health fallback
      }

      // 旧版 Go 后端尚未部署 /nodes/:id/control 时，平滑降级读取 /health 展示在线状态
      if (!healthFallbackMap) {
        try {
          const hRes = await fetch(`${apiBase}/api/v1/admin/health`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${adminToken}` },
          })
          if (hRes.ok) {
            const hJson = await hRes.json()
            healthFallbackMap = hJson?.nodes || {}
          } else {
            healthFallbackMap = {}
          }
        } catch {
          healthFallbackMap = {}
        }
      }
      const info = healthFallbackMap?.[b.node_id] || null
      return {
        ...b,
        online: Boolean(info),
        info,
        override: null,
        today_gp: 0,
      }
    })
  )

  return new Response(
    JSON.stringify({
      db_enabled: true,
      control_supported: controlSupported,
      nodes: enriched,
    }),
    { status: 200, headers: JSON_HEADERS }
  )
}

// PUT /api/my-nodes -> 方案一：节点拥有者本人修改服务端调度覆盖参数（兼容老节点）
export async function onRequestPut(context) {
  const { request, env } = context
  const auth = await verifyLoggedInUser(request, env)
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

  let body = {}
  try {
    body = await request.json()
  } catch {
    return new Response(JSON.stringify({ error: '无效的 JSON 请求体' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  const nodeId = String(body?.node_id || '').trim()
  if (!nodeId) {
    return new Response(JSON.stringify({ error: '缺少 node_id' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  const own = await assertStrictNodeOwner(db, nodeId, auth.tgId)
  if (!own.ok) {
    return new Response(JSON.stringify({ error: own.error }), {
      status: own.status,
      headers: JSON_HEADERS,
    })
  }

  const adminToken = String(env?.ADMIN_TOKEN || '').trim()
  if (!adminToken) {
    return new Response(JSON.stringify({ error: '后端通信令牌未配置' }), {
      status: 503,
      headers: JSON_HEADERS,
    })
  }

  const payload = {
    paused: Boolean(body?.paused),
    free_quota_only: Boolean(body?.free_quota_only),
    ...(body?.gp_cost_willingness !== null && body?.gp_cost_willingness !== undefined && body?.gp_cost_willingness !== ''
      ? { gp_cost_willingness: Number(body.gp_cost_willingness) }
      : {}),
    ...(body?.max_daily_gp !== null && body?.max_daily_gp !== undefined && body?.max_daily_gp !== ''
      ? { max_daily_gp: Number(body.max_daily_gp) }
      : {}),
  }

  try {
    const upstream = await fetch(
      `${getApiBase(env)}/api/v1/admin/nodes/${encodeURIComponent(nodeId)}/override`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    )
    const text = await upstream.text()
    if (upstream.status === 404) {
      return new Response(
        JSON.stringify({ error: '当前线上 Go 后端为旧版本，待新版后端上线后即可启用在线控参' }),
        { status: 501, headers: JSON_HEADERS }
      )
    }
    return new Response(text, { status: upstream.status, headers: JSON_HEADERS })
  } catch {
    return new Response(JSON.stringify({ error: '请求后端调度接口失败' }), {
      status: 502,
      headers: JSON_HEADERS,
    })
  }
}

// POST /api/my-nodes -> 方案二：透传节点主浏览器本地 HMAC-SHA256 签名的零信任热更新指令给节点本体
export async function onRequestPost(context) {
  const { request, env } = context
  const auth = await verifyLoggedInUser(request, env)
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

  let body = {}
  try {
    body = await request.json()
  } catch {
    return new Response(JSON.stringify({ error: '无效的 JSON 请求体' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  const nodeId = String(body?.node_id || '').trim()
  if (!nodeId || !body?.signature || !body?.request_id) {
    return new Response(JSON.stringify({ error: '缺少 node_id、request_id 或本地 HMAC 签名' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  const own = await assertStrictNodeOwner(db, nodeId, auth.tgId)
  if (!own.ok) {
    return new Response(JSON.stringify({ error: own.error }), {
      status: own.status,
      headers: JSON_HEADERS,
    })
  }

  const adminToken = String(env?.ADMIN_TOKEN || '').trim()
  if (!adminToken) {
    return new Response(JSON.stringify({ error: '后端通信令牌未配置' }), {
      status: 503,
      headers: JSON_HEADERS,
    })
  }

  try {
    const upstream = await fetch(
      `${getApiBase(env)}/api/v1/admin/nodes/${encodeURIComponent(nodeId)}/remote-config`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }
    )
    const text = await upstream.text()
    if (upstream.status === 404) {
      return new Response(
        JSON.stringify({ error: '当前线上 Go 后端为旧版本，待新版后端上线后即可启用零信任节点热更新' }),
        { status: 501, headers: JSON_HEADERS }
      )
    }
    return new Response(text, { status: upstream.status, headers: JSON_HEADERS })
  } catch {
    return new Response(JSON.stringify({ error: '透传节点热更新指令失败' }), {
      status: 502,
      headers: JSON_HEADERS,
    })
  }
}
