import {
  JSON_HEADERS,
  getSharedDb,
  verifyAdminByApiKey,
} from '../../../server-lib/admin-auth.js'

const SHANGHAI_OFFSET_MS = 8 * 3600 * 1000

function formatShanghaiDay(ms) {
  return new Date(ms + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10)
}

// GET /api/admin/user-stats?days=14 -> 仅管理员可查看全站用户绑定构成 + 每日新增注册与双绑转化趋势（不含任何 PII）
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

  const url = new URL(request.url)
  const rawDays = Number.parseInt(url.searchParams.get('days') || '14', 10)
  const days = [7, 14, 30].includes(rawDays) ? rawDays : 14

  try {
    // 兼容未执行过迁移的旧表，确保 dual_bound_at 列存在
    try {
      await db.prepare(`ALTER TABLE users ADD COLUMN dual_bound_at TEXT`).run()
    } catch {
      // column already exists
    }

    const nowMs = Date.now()
    const since24h = new Date(nowMs - 24 * 3600 * 1000).toISOString()
    const since7d = new Date(nowMs - 7 * 86400 * 1000).toISOString()
    // 往前多取 1 天作为时区缓冲，确保 UTC+8 边界完整
    const sinceRange = new Date(nowMs - (days + 1) * 86400 * 1000).toISOString()

    const [summary, regRows, bindRows] = await Promise.all([
      db
        .prepare(
          `SELECT
             COUNT(*) AS total_users,
             COALESCE(SUM(CASE WHEN telegram_id IS NOT NULL AND (google_id IS NULL OR google_id = '') THEN 1 ELSE 0 END), 0) AS tg_only,
             COALESCE(SUM(CASE WHEN telegram_id IS NULL AND google_id IS NOT NULL AND google_id != '' THEN 1 ELSE 0 END), 0) AS google_only,
             COALESCE(SUM(CASE WHEN telegram_id IS NOT NULL AND google_id IS NOT NULL AND google_id != '' THEN 1 ELSE 0 END), 0) AS tg_and_google,
             COALESCE(SUM(CASE WHEN telegram_id IS NOT NULL THEN 1 ELSE 0 END), 0) AS tg_total,
             COALESCE(SUM(CASE WHEN google_id IS NOT NULL AND google_id != '' THEN 1 ELSE 0 END), 0) AS google_total,
             COALESCE(SUM(CASE WHEN status = 'banned' THEN 1 ELSE 0 END), 0) AS banned_users,
             COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END), 0) AS new_24h,
             COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END), 0) AS new_7d,
             COALESCE(SUM(CASE WHEN dual_bound_at IS NOT NULL AND dual_bound_at >= ? THEN 1 ELSE 0 END), 0) AS bound_7d
           FROM users`
        )
        .bind(since24h, since7d, since7d)
        .first(),
      db
        .prepare(
          `SELECT
             date(datetime(created_at, '+8 hours')) AS day,
             COUNT(*) AS total,
             COALESCE(SUM(CASE WHEN provider = 'google' THEN 1 ELSE 0 END), 0) AS google_new,
             COALESCE(SUM(CASE WHEN provider = 'telegram' OR (provider != 'google' AND telegram_id IS NOT NULL) THEN 1 ELSE 0 END), 0) AS tg_new
           FROM users
           WHERE created_at >= ?
           GROUP BY day
           ORDER BY day ASC`
        )
        .bind(sinceRange)
        .all(),
      db
        .prepare(
          `SELECT
             date(datetime(dual_bound_at, '+8 hours')) AS day,
             COUNT(*) AS bound_new
           FROM users
           WHERE dual_bound_at IS NOT NULL AND dual_bound_at >= ?
           GROUP BY day
           ORDER BY day ASC`
        )
        .bind(sinceRange)
        .all(),
    ])

    const regMap = new Map()
    for (const r of regRows.results || []) {
      if (r.day) regMap.set(String(r.day), r)
    }
    const bindMap = new Map()
    for (const r of bindRows.results || []) {
      if (r.day) bindMap.set(String(r.day), Number(r.bound_new || 0))
    }

    // 按北京时间（UTC+8）连续补齐最近 N 天
    const todayShStr = formatShanghaiDay(nowMs)
    const todayShUtcMidnight = Date.parse(`${todayShStr}T00:00:00Z`)
    const daily = []
    let periodTotal = 0
    let periodTgNew = 0
    let periodGoogleNew = 0
    let periodBoundNew = 0

    for (let i = days - 1; i >= 0; i--) {
      const dayStr = new Date(todayShUtcMidnight - i * 86400 * 1000).toISOString().slice(0, 10)
      const rr = regMap.get(dayStr)
      const total = Number(rr?.total || 0)
      const tgNew = Number(rr?.tg_new || 0)
      const googleNew = Number(rr?.google_new || 0)
      const boundNew = Number(bindMap.get(dayStr) || 0)

      periodTotal += total
      periodTgNew += tgNew
      periodGoogleNew += googleNew
      periodBoundNew += boundNew

      daily.push({
        day: dayStr,
        label: dayStr.slice(5), // MM-DD
        total,
        tg_new: tgNew,
        google_new: googleNew,
        bound_new: boundNew,
      })
    }

    return new Response(
      JSON.stringify({
        ok: true,
        days,
        total_users: Number(summary?.total_users || 0),
        tg_only: Number(summary?.tg_only || 0),
        google_only: Number(summary?.google_only || 0),
        tg_and_google: Number(summary?.tg_and_google || 0),
        tg_total: Number(summary?.tg_total || 0),
        google_total: Number(summary?.google_total || 0),
        banned_users: Number(summary?.banned_users || 0),
        new_24h: Number(summary?.new_24h || 0),
        new_7d: Number(summary?.new_7d || 0),
        bound_7d: Number(summary?.bound_7d || 0),
        period: {
          total: periodTotal,
          tg_new: periodTgNew,
          google_new: periodGoogleNew,
          bound_new: periodBoundNew,
        },
        daily,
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
