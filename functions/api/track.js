import {
  computeVisitorHash,
  extractRequestMeta,
  getTodayCN,
  isLikelyBot,
  normalizePagePath,
  normalizeToolId,
  recordEventD1,
  recordEventKV,
} from '../../server-lib/analytics.js'

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
}

export async function onRequestPost(context) {
  const { request, env } = context

  if (isLikelyBot(request)) {
    return new Response(JSON.stringify({ ok: true, skipped: 'bot' }), {
      status: 200,
      headers: JSON_HEADERS,
    })
  }

  let body = {}
  try {
    const raw = await request.text()
    body = raw ? JSON.parse(raw) : {}
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  const type = body?.type === 'click' ? 'click' : body?.type === 'pageview' ? 'pageview' : null
  if (!type) {
    return new Response(JSON.stringify({ error: 'Unsupported event type' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  let target = null
  if (type === 'click') {
    target = normalizeToolId(body?.target)
    if (!target) {
      return new Response(JSON.stringify({ error: 'Unknown tool target' }), {
        status: 400,
        headers: JSON_HEADERS,
      })
    }
  } else {
    target = normalizePagePath(body?.target || '/')
  }

  const db = env?.ANALYTICS_DB
  const kv = env?.CLICKS
  if (!db && !kv) {
    return new Response(JSON.stringify({ ok: false, error: 'No storage bound' }), {
      status: 503,
      headers: JSON_HEADERS,
    })
  }

  const day = getTodayCN()
  const visitorHash = await computeVisitorHash(request, day, env?.ANALYTICS_SALT)
  const { country, device } = extractRequestMeta(request)
  const event = { day, kind: type, target, visitorHash, country, device }

  try {
    if (db) {
      await recordEventD1(db, event)
    } else {
      await recordEventKV(kv, event)
    }
    return new Response(JSON.stringify({ ok: true, engine: db ? 'd1' : 'kv' }), {
      status: 200,
      headers: JSON_HEADERS,
    })
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: err?.message || 'Storage error' }),
      { status: 500, headers: JSON_HEADERS }
    )
  }
}
