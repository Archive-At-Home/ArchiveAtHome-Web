import { ensureManagementSchema, getSharedDb } from '../../server-lib/admin-auth.js'

const PUBLIC_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'public, max-age=60, s-maxage=60',
}

// GET /api/public-partners -> 公开返回已启用的官方认证合作 Bot 列表（严格脱敏，绝不暴露 client_secret 或内部节点 ID）
export async function onRequestGet(context) {
  const { env } = context
  const db = getSharedDb(env)
  if (!db) {
    return new Response(JSON.stringify({ ok: true, bots: [] }), {
      status: 200,
      headers: PUBLIC_HEADERS,
    })
  }

  try {
    await ensureManagementSchema(db)
    const res = await db
      .prepare(
        `SELECT bot_username, display_name, tier, gp_multiplier, quota_multiplier, allow_preview_check, note
         FROM partner_bots
         WHERE enabled = 1
         ORDER BY CASE WHEN tier = 'partner' THEN 0 ELSE 1 END, updated_at DESC`
      )
      .all()

    const bots = (res.results || []).map((b) => ({
      bot_username: b.bot_username,
      display_name: b.display_name || b.bot_username,
      tier: b.tier === 'partner' ? 'partner' : 'verified',
      gp_multiplier: Number(b.gp_multiplier ?? 1),
      quota_multiplier: Number(b.quota_multiplier ?? 1),
      allow_preview_check: Boolean(b.allow_preview_check),
      note: b.note || null,
    }))

    return new Response(JSON.stringify({ ok: true, bots }), {
      status: 200,
      headers: PUBLIC_HEADERS,
    })
  } catch {
    return new Response(JSON.stringify({ ok: true, bots: [] }), {
      status: 200,
      headers: PUBLIC_HEADERS,
    })
  }
}
