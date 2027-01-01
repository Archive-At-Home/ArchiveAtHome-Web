import {
  computeVisitorHash,
  extractRequestMeta,
  getTodayCN,
  isLikelyBot,
  normalizeToolId,
  recordEventD1,
  recordEventKV,
} from '../../server-lib/analytics.js'

async function handleClick(context) {
  const { env, request } = context

  if (isLikelyBot(request)) {
    return new Response('skipped', { status: 200, headers: { 'Cache-Control': 'no-store' } })
  }

  const url = new URL(request.url)
  let rawTool = url.searchParams.get('tool')

  if (!rawTool && request.method === 'POST') {
    try {
      const body = await request.json()
      rawTool = body?.tool || body?.target
    } catch {
      rawTool = ''
    }
  }

  const tool = normalizeToolId(rawTool)
  if (!tool) {
    return new Response('Missing or invalid tool', { status: 400 })
  }

  const db = env?.ANALYTICS_DB
  const kv = env?.CLICKS
  if (!db && !kv) {
    return new Response('Analytics storage not bound', { status: 503 })
  }

  const day = getTodayCN()
  const visitorHash = await computeVisitorHash(request, day, env?.ANALYTICS_SALT)
  const { country, device } = extractRequestMeta(request)
  const event = { day, kind: 'click', target: tool, visitorHash, country, device }

  if (db) {
    await recordEventD1(db, event)
  } else {
    await recordEventKV(kv, event)
  }

  return new Response('ok', { status: 200, headers: { 'Cache-Control': 'no-store' } })
}

export async function onRequestGet(context) {
  return handleClick(context)
}

export async function onRequestPost(context) {
  return handleClick(context)
}
