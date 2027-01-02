import {
  JSON_HEADERS,
  getSharedDb,
  verifyAdminByApiKey,
} from '../../../server-lib/admin-auth.js'

// GET /api/admin/user-stats -> 仅管理员可查看全站用户绑定构成统计（Telegram / Google / 双绑，不含任何 PII）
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
      JSON.stringify({ error: '未绑定共享 D1 数据库，暂无法统计用户构成' }),
      { status: 503, headers: JSON_HEADERS }
    )
  }

  try {
    const since7d = new Date(Date.now() - 7 * 86400 * 1000).toISOString()
    const row = await db
      .prepare(
        `SELECT
           COUNT(*) AS total_users,
           COALESCE(SUM(CASE WHEN telegram_id IS NOT NULL AND (google_id IS NULL OR google_id = '') THEN 1 ELSE 0 END), 0) AS tg_only,
           COALESCE(SUM(CASE WHEN telegram_id IS NULL AND google_id IS NOT NULL AND google_id != '' THEN 1 ELSE 0 END), 0) AS google_only,
           COALESCE(SUM(CASE WHEN telegram_id IS NOT NULL AND google_id IS NOT NULL AND google_id != '' THEN 1 ELSE 0 END), 0) AS tg_and_google,
           COALESCE(SUM(CASE WHEN telegram_id IS NOT NULL THEN 1 ELSE 0 END), 0) AS tg_total,
           COALESCE(SUM(CASE WHEN google_id IS NOT NULL AND google_id != '' THEN 1 ELSE 0 END), 0) AS google_total,
           COALESCE(SUM(CASE WHEN status = 'banned' THEN 1 ELSE 0 END), 0) AS banned_users,
           COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END), 0) AS new_7d
         FROM users`
      )
      .bind(since7d)
      .first()

    return new Response(
      JSON.stringify({
        ok: true,
        total_users: Number(row?.total_users || 0),
        tg_only: Number(row?.tg_only || 0),
        google_only: Number(row?.google_only || 0),
        tg_and_google: Number(row?.tg_and_google || 0),
        tg_total: Number(row?.tg_total || 0),
        google_total: Number(row?.google_total || 0),
        banned_users: Number(row?.banned_users || 0),
        new_7d: Number(row?.new_7d || 0),
        generated_at: new Date().toISOString(),
      }),
      { status: 200, headers: JSON_HEADERS }
    )
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : '读取用户统计失败',
      }),
      { status: 500, headers: JSON_HEADERS }
    )
  }
}
