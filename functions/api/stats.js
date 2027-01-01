import { queryStatsD1, queryStatsKV } from '../../server-lib/analytics.js'
import { JSON_HEADERS, verifyAccessByApiKey } from '../../server-lib/admin-auth.js'

export async function onRequestGet(context) {
  const { request, env } = context

  const auth = await verifyAccessByApiKey(request, env, { allowPrivileged: true })
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: JSON_HEADERS,
    })
  }

  const db = env?.ANALYTICS_DB
  const kv = env?.CLICKS

  if (!db && !kv) {
    return new Response(
      JSON.stringify({
        error: 'Analytics storage not bound (bind ANALYTICS_DB D1 or CLICKS KV)',
      }),
      { status: 503, headers: JSON_HEADERS }
    )
  }

  const url = new URL(request.url)
  const daysParam = Number(url.searchParams.get('days') || 7)
  const days = [7, 14, 30].includes(daysParam) ? daysParam : 7

  try {
    const payload = db
      ? await queryStatsD1(db, kv, days)
      : await queryStatsKV(kv, days)

    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: JSON_HEADERS,
    })
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err?.message || 'Failed to load analytics' }),
      { status: 500, headers: JSON_HEADERS }
    )
  }
}
