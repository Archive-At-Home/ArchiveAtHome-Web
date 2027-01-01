import {
  JSON_HEADERS,
  ensureManagementSchema,
  getApiBase,
  getSharedDb,
  verifyAdminByApiKey,
} from '../../../server-lib/admin-auth.js'

async function callBackendAdmin(env, method, path, body) {
  const adminToken = String(env?.ADMIN_TOKEN || '').trim()
  if (!adminToken) {
    throw new Error('Cloudflare Pages 尚未配置 ADMIN_TOKEN，无法同步修改主站后端用户等级')
  }
  const headers = { Authorization: `Bearer ${adminToken}` }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(`${getApiBase(env)}/api/v1/admin/${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let json = {}
  try {
    json = text ? JSON.parse(text) : {}
  } catch {
    json = { error: text }
  }
  if (!res.ok) {
    throw new Error(json?.error || `后端接口返回 HTTP ${res.status}`)
  }
  return json
}

async function resolveUserOnBackend(env, idOrTgId) {
  const q = String(idOrTgId || '').trim()
  try {
    return await callBackendAdmin(env, 'GET', `users/${encodeURIComponent(q)}`)
  } catch (err) {
    if (/^\d{5,15}$/.test(q)) {
      return await callBackendAdmin(env, 'GET', `users/by-telegram/${encodeURIComponent(q)}`)
    }
    throw err
  }
}

// GET /api/admin/sponsors -> 获取赞助者列表与赞助兑换码（共享 D1）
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
  if (!db) {
    return new Response(
      JSON.stringify({ db_enabled: false, sponsors: [], redeem_codes: [] }),
      { status: 200, headers: JSON_HEADERS }
    )
  }

  await ensureManagementSchema(db)
  const [spRes, codeRes] = await db.batch([
    db.prepare('SELECT * FROM sponsors ORDER BY created_at DESC LIMIT 80'),
    db.prepare('SELECT * FROM redeem_codes ORDER BY created_at DESC LIMIT 50'),
  ])

  return new Response(
    JSON.stringify({
      db_enabled: true,
      sponsors: spRes.results || [],
      redeem_codes: codeRes.results || [],
    }),
    { status: 200, headers: JSON_HEADERS }
  )
}

// POST /api/admin/sponsors -> action: 'grant' | 'gencode' | 'sweep'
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

  const action = String(body?.action || 'grant')
  const actor = auth.tgId ? `tg:${auth.tgId}` : auth.email ? `email:${auth.email}` : 'web:admin'
  const now = Math.floor(Date.now() / 1000)

  if (action === 'gencode') {
    const level = Number(body?.level)
    const durationDays = Number(body?.duration_days ?? 30)
    const maxUses = Number(body?.max_uses ?? 1)
    const note = String(body?.note || '').trim().slice(0, 120)
    if (!Number.isInteger(level) || level < 1 || !Number.isFinite(durationDays) || durationDays < 0 || !Number.isInteger(maxUses) || maxUses < 1) {
      return new Response(JSON.stringify({ error: '等级、天数或使用次数参数无效' }), {
        status: 400,
        headers: JSON_HEADERS,
      })
    }
    const code = 'AAH-' + crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()
    await db
      .prepare(
        `INSERT INTO redeem_codes (code, level, duration_days, max_uses, used_count, note, created_by, created_at)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
      )
      .bind(code, level, Math.floor(durationDays), maxUses, note || null, actor, now)
      .run()
    return new Response(
      JSON.stringify({
        ok: true,
        redeem_code: {
          code,
          level,
          duration_days: Math.floor(durationDays),
          max_uses: maxUses,
          used_count: 0,
          note: note || null,
          created_by: actor,
          created_at: now,
        },
      }),
      { status: 200, headers: JSON_HEADERS }
    )
  }

  if (action === 'sweep') {
    const expired = (
      await db
        .prepare("SELECT * FROM sponsors WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= ?")
        .bind(now)
        .all()
    ).results || []

    let downgraded = 0
    const errors = []
    for (const row of expired) {
      try {
        await db.prepare("UPDATE sponsors SET status = 'expired', updated_at = ? WHERE id = ?").bind(now, row.id).run()
        const fallback = await db
          .prepare(
            "SELECT level FROM sponsors WHERE user_id = ? AND id != ? AND status = 'active' AND (expires_at IS NULL OR expires_at > ?) ORDER BY level DESC LIMIT 1"
          )
          .bind(row.user_id, row.id, now)
          .first()
        const targetLvl = fallback ? fallback.level : 0
        await callBackendAdmin(env, 'PUT', `users/${encodeURIComponent(row.user_id)}/level`, { level: targetLvl })
        downgraded += 1
      } catch (err) {
        errors.push(`${row.user_id}: ${err?.message || 'failed'}`)
      }
    }
    return new Response(
      JSON.stringify({ ok: true, checked: expired.length, downgraded, errors }),
      { status: 200, headers: JSON_HEADERS }
    )
  }

  // Default action: grant
  const query = String(body?.user_id || '').trim()
  const level = Number(body?.level)
  const durationDays = Number(body?.duration_days ?? 30)
  const note = String(body?.note || '').trim().slice(0, 120)

  if (!query || !Number.isInteger(level) || level < 1 || !Number.isFinite(durationDays) || durationDays < 0) {
    return new Response(JSON.stringify({ error: '请填写有效的用户 ID / TG ID、等级（≥1）和天数（0=永久）' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  try {
    const profile = await resolveUserOnBackend(env, query)
    const userId = String(profile?.user?.id || query)
    const tgId = profile?.user?.telegram_id != null ? String(profile.user.telegram_id) : /^\d{5,15}$/.test(query) ? query : null
    await callBackendAdmin(env, 'PUT', `users/${encodeURIComponent(userId)}/level`, { level })

    const id = crypto.randomUUID().slice(0, 12)
    const expiresAt = durationDays > 0 ? now + Math.floor(durationDays) * 86400 : null
    await db
      .prepare(
        `INSERT INTO sponsors (id, user_id, tg_id, level, expires_at, status, note, granted_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`
      )
      .bind(id, userId, tgId, level, expiresAt, note || null, actor, now, now)
      .run()

    return new Response(
      JSON.stringify({
        ok: true,
        sponsor: { id, user_id: userId, tg_id: tgId, level, expires_at: expiresAt, status: 'active', note: note || null, granted_by: actor, created_at: now, updated_at: now },
      }),
      { status: 200, headers: JSON_HEADERS }
    )
  } catch (err) {
    return new Response(JSON.stringify({ error: err?.message || '赞助提权失败' }), {
      status: 500,
      headers: JSON_HEADERS,
    })
  }
}

// DELETE /api/admin/sponsors?id=... (撤销赞助并降级) 或 ?code=... (删除兑换码)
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
  await ensureManagementSchema(db)

  const url = new URL(request.url)
  const code = (url.searchParams.get('code') || '').trim()
  if (code) {
    await db.prepare('DELETE FROM redeem_codes WHERE code = ?').bind(code).run()
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: JSON_HEADERS })
  }

  const id = (url.searchParams.get('id') || '').trim()
  if (!id) {
    return new Response(JSON.stringify({ error: '缺少 id 或 code 参数' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  const row = await db.prepare('SELECT * FROM sponsors WHERE id = ?').bind(id).first()
  if (!row) {
    return new Response(JSON.stringify({ error: '未找到该赞助记录' }), {
      status: 404,
      headers: JSON_HEADERS,
    })
  }

  const now = Math.floor(Date.now() / 1000)
  await db.prepare("UPDATE sponsors SET status = 'revoked', updated_at = ? WHERE id = ?").bind(now, id).run()

  let backendWarning = null
  if (row.status === 'active') {
    try {
      const fallback = await db
        .prepare(
          "SELECT level FROM sponsors WHERE user_id = ? AND id != ? AND status = 'active' AND (expires_at IS NULL OR expires_at > ?) ORDER BY level DESC LIMIT 1"
        )
        .bind(row.user_id, id, now)
        .first()
      await callBackendAdmin(env, 'PUT', `users/${encodeURIComponent(row.user_id)}/level`, {
        level: fallback ? fallback.level : 0,
      })
    } catch (err) {
      backendWarning = err?.message || '同步调回后端等级失败'
    }
  }

  return new Response(JSON.stringify({ ok: true, warning: backendWarning }), {
    status: 200,
    headers: JSON_HEADERS,
  })
}
