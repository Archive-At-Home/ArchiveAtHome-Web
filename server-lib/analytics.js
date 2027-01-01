export const TOOL_IDS = [
  'hv-pocket',
  'userscript-install',
  'cookie-main',
  'cookie-backup',
  'xmomo-shop',
]

const TOOL_SET = new Set(TOOL_IDS)

const BOT_PATTERN =
  /bot|crawl|spider|slurp|mediapartners|headlesschrome|phantomjs|puppeteer|playwright|selenium|curl|wget|python-requests|aiohttp|httpie|postman|insomnia|lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot|bytespider|gptbot|claudebot|anthropic-ai|ccbot|semrush|ahrefs|mj12bot|dotbot|facebookexternalhit|twitterbot|telegrambot|discordbot|whatsapp|slackbot|linkedinbot|applebot|bingpreview|yandex/i

export function isLikelyBot(request) {
  const ua = (request.headers.get('user-agent') || '').trim()
  if (!ua || ua.length < 12) return true
  if (BOT_PATTERN.test(ua)) return true

  const purpose = (
    request.headers.get('purpose') ||
    request.headers.get('sec-purpose') ||
    ''
  ).toLowerCase()
  if (purpose.includes('prefetch') || purpose.includes('prerender')) {
    return true
  }
  return false
}

export function detectDevice(ua = '') {
  const s = ua.toLowerCase()
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(s)) {
    return 'Tablet'
  }
  if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile|wpdesktop/i.test(s)) {
    return 'Mobile'
  }
  return 'Desktop'
}

export function getTodayCN(date = new Date()) {
  // UTC+8 (Asia/Shanghai)
  const cn = new Date(date.getTime() + 8 * 3600 * 1000)
  return cn.toISOString().slice(0, 10)
}

export function getRecentDaysCN(days = 7) {
  const clamped = Math.max(1, Math.min(30, Number(days) || 7))
  const list = []
  const now = Date.now()
  for (let i = clamped - 1; i >= 0; i--) {
    list.push(getTodayCN(new Date(now - i * 86400 * 1000)))
  }
  return list
}

export function normalizePagePath(raw = '/') {
  let p = String(raw || '/').trim()
  if (!p.startsWith('/')) p = '/' + p
  p = p.split('?')[0].split('#')[0]
  p = p.replace(/\/index\.html$/i, '/').replace(/\.html$/i, '')
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1)
  if (!p) p = '/'
  return p.slice(0, 80)
}

export function normalizeToolId(raw = '') {
  const t = String(raw || '').trim()
  // 兼容旧版商店标识映射到当前唯一商店
  if (t === 'mhby-shop' || t === 'mhdy-shop' || t === 'telegram-shop') return 'xmomo-shop'
  return TOOL_SET.has(t) ? t : null
}

export async function computeVisitorHash(request, day, salt = 'aah-analytics-v2') {
  const ip =
    request.headers.get('cf-connecting-ip') ||
    (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() ||
    'unknown-ip'
  const ua = request.headers.get('user-agent') || 'unknown-ua'
  const lang = (request.headers.get('accept-language') || '').slice(0, 16)
  const raw = `${day}|${ip}|${ua}|${lang}|${salt}`
  const bytes = new TextEncoder().encode(raw)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  // 16 hex chars (64-bit) — collision-free at daily scale & compact
  return hex.slice(0, 16)
}

export function extractRequestMeta(request) {
  const ua = request.headers.get('user-agent') || ''
  const country = (request.cf && request.cf.country) || 'ZZ'
  const device = detectDevice(ua)
  return { country, device }
}

// ─────────────────────────────────────────────
// Engine A: Cloudflare D1 (Free: 100k writes/day, 5M reads/day)
// ─────────────────────────────────────────────

let d1Initialized = false

async function ensureD1Schema(db) {
  if (d1Initialized) return
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS analytics_daily_visitors (
        day TEXT NOT NULL,
        kind TEXT NOT NULL,
        target TEXT NOT NULL,
        visitor_hash TEXT NOT NULL,
        country TEXT NOT NULL DEFAULT 'ZZ',
        device TEXT NOT NULL DEFAULT 'Desktop',
        hits INTEGER NOT NULL DEFAULT 1,
        first_seen INTEGER NOT NULL,
        last_seen INTEGER NOT NULL,
        PRIMARY KEY (day, kind, target, visitor_hash)
      )
    `),
    db.prepare(`
      CREATE INDEX IF NOT EXISTS idx_adv_day_kind
      ON analytics_daily_visitors (day, kind)
    `),
    db.prepare(`
      CREATE INDEX IF NOT EXISTS idx_adv_kind_target
      ON analytics_daily_visitors (kind, target)
    `),
  ])
  d1Initialized = true
}

export async function recordEventD1(db, { day, kind, target, visitorHash, country, device }) {
  await ensureD1Schema(db)
  const now = Math.floor(Date.now() / 1000)
  await db
    .prepare(
      `INSERT INTO analytics_daily_visitors
        (day, kind, target, visitor_hash, country, device, hits, first_seen, last_seen)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT(day, kind, target, visitor_hash)
       DO UPDATE SET hits = hits + 1, last_seen = excluded.last_seen`
    )
    .bind(day, kind, target, visitorHash, country, device, now, now)
    .run()

  // Also record global site UV/PV marker for pageview events so site-wide UV is deduplicated across pages
  if (kind === 'pageview') {
    await db
      .prepare(
        `INSERT INTO analytics_daily_visitors
          (day, kind, target, visitor_hash, country, device, hits, first_seen, last_seen)
         VALUES (?, 'site', '__all__', ?, ?, ?, 1, ?, ?)
         ON CONFLICT(day, kind, target, visitor_hash)
         DO UPDATE SET hits = hits + 1, last_seen = excluded.last_seen`
      )
      .bind(day, visitorHash, country, device, now, now)
      .run()
  }
}

export async function queryStatsD1(db, kv, days = 7) {
  await ensureD1Schema(db)
  const dayList = getRecentDaysCN(days)
  const startDay = dayList[0]
  const today = dayList[dayList.length - 1]

  const [
    sitePeriodRes,
    siteTodayRes,
    siteDailyRes,
    clickDailyRes,
    toolsPeriodRes,
    toolsAllTimeRes,
    countriesRes,
    devicesRes,
    pagesRes,
  ] = await db.batch([
    // 1. Period site UV (distinct visitor_hash across period) & PV
    db
      .prepare(
        `SELECT COUNT(DISTINCT visitor_hash) AS uv, COALESCE(SUM(hits), 0) AS pv
         FROM analytics_daily_visitors
         WHERE kind = 'site' AND day >= ?`
      )
      .bind(startDay),
    // 2. Today site UV & PV
    db
      .prepare(
        `SELECT COUNT(DISTINCT visitor_hash) AS uv, COALESCE(SUM(hits), 0) AS pv
         FROM analytics_daily_visitors
         WHERE kind = 'site' AND day = ?`
      )
      .bind(today),
    // 3. Daily site trend
    db
      .prepare(
        `SELECT day, COUNT(DISTINCT visitor_hash) AS uv, COALESCE(SUM(hits), 0) AS pv
         FROM analytics_daily_visitors
         WHERE kind = 'site' AND day >= ?
         GROUP BY day`
      )
      .bind(startDay),
    // 4. Daily tool click trend
    db
      .prepare(
        `SELECT day, COUNT(DISTINCT visitor_hash) AS uv, COALESCE(SUM(hits), 0) AS pv
         FROM analytics_daily_visitors
         WHERE kind = 'click' AND day >= ?
         GROUP BY day`
      )
      .bind(startDay),
    // 5. Tools in period
    db
      .prepare(
        `SELECT target, COUNT(DISTINCT visitor_hash) AS uv, COALESCE(SUM(hits), 0) AS pv
         FROM analytics_daily_visitors
         WHERE kind = 'click' AND day >= ?
         GROUP BY target`
      )
      .bind(startDay),
    // 6. Tools all-time
    db.prepare(
      `SELECT target, COUNT(DISTINCT visitor_hash) AS uv, COALESCE(SUM(hits), 0) AS pv
       FROM analytics_daily_visitors
       WHERE kind = 'click'
       GROUP BY target`
    ),
    // 7. Countries by unique visitors in period
    db
      .prepare(
        `SELECT country, COUNT(DISTINCT visitor_hash) AS uv
         FROM analytics_daily_visitors
         WHERE kind = 'site' AND day >= ?
         GROUP BY country
         ORDER BY uv DESC
         LIMIT 8`
      )
      .bind(startDay),
    // 8. Devices by unique visitors in period
    db
      .prepare(
        `SELECT device, COUNT(DISTINCT visitor_hash) AS uv
         FROM analytics_daily_visitors
         WHERE kind = 'site' AND day >= ?
         GROUP BY device
         ORDER BY uv DESC`
      )
      .bind(startDay),
    // 9. Top pages in period
    db
      .prepare(
        `SELECT target AS path, COUNT(DISTINCT visitor_hash) AS uv, COALESCE(SUM(hits), 0) AS pv
         FROM analytics_daily_visitors
         WHERE kind = 'pageview' AND day >= ?
         GROUP BY target
         ORDER BY uv DESC, pv DESC
         LIMIT 8`
      )
      .bind(startDay),
  ])

  // Optional legacy KV click counts to preserve historical totals
  const legacyClicks = await readLegacyKvClicks(kv)

  const siteDailyMap = new Map((siteDailyRes.results || []).map((r) => [r.day, r]))
  const clickDailyMap = new Map((clickDailyRes.results || []).map((r) => [r.day, r]))

  const dailyTrend = dayList.map((day) => {
    const s = siteDailyMap.get(day)
    const c = clickDailyMap.get(day)
    return {
      day,
      siteUv: Number(s?.uv || 0),
      sitePv: Number(s?.pv || 0),
      clickUv: Number(c?.uv || 0),
      clickPv: Number(c?.pv || 0),
    }
  })

  const periodToolMap = new Map((toolsPeriodRes.results || []).map((r) => [r.target, r]))
  const allTimeToolMap = new Map((toolsAllTimeRes.results || []).map((r) => [r.target, r]))

  const tools = TOOL_IDS.map((id) => {
    const p = periodToolMap.get(id)
    const a = allTimeToolMap.get(id)
    const legacy = legacyClicks[id] || 0
    return {
      id,
      uv: Number(p?.uv || 0),
      pv: Number(p?.pv || 0),
      allTimeUv: Number(a?.uv || 0),
      allTimePv: Number(a?.pv || 0) + legacy,
      legacyPv: legacy,
    }
  }).sort((a, b) => b.uv - a.uv || b.pv - a.pv)

  const totalClickUvRow = await db
    .prepare(
      `SELECT COUNT(DISTINCT visitor_hash) AS uv, COALESCE(SUM(hits), 0) AS pv
       FROM analytics_daily_visitors
       WHERE kind = 'click' AND day >= ?`
    )
    .bind(startDay)
    .first()

  const sitePeriod = sitePeriodRes.results?.[0] || { uv: 0, pv: 0 }
  const siteToday = siteTodayRes.results?.[0] || { uv: 0, pv: 0 }

  return {
    engine: 'd1',
    days: dayList.length,
    today,
    summary: {
      siteUv: Number(sitePeriod.uv || 0),
      sitePv: Number(sitePeriod.pv || 0),
      todayUv: Number(siteToday.uv || 0),
      todayPv: Number(siteToday.pv || 0),
      clickUv: Number(totalClickUvRow?.uv || 0),
      clickPv: Number(totalClickUvRow?.pv || 0),
    },
    tools,
    dailyTrend,
    countries: (countriesRes.results || []).map((r) => ({
      code: r.country || 'ZZ',
      uv: Number(r.uv || 0),
    })),
    devices: (devicesRes.results || []).map((r) => ({
      name: r.device || 'Desktop',
      uv: Number(r.uv || 0),
    })),
    topPages: (pagesRes.results || []).map((r) => ({
      path: r.path,
      uv: Number(r.uv || 0),
      pv: Number(r.pv || 0),
    })),
  }
}

// ─────────────────────────────────────────────
// Engine B: Cloudflare KV fallback (Uses existing CLICKS KV binding)
// Compact 1-key-per-day design to conserve KV free-tier write quota
// ─────────────────────────────────────────────

const KV_DAY_PREFIX = 'aah:v2:day:'
const KV_DAY_TTL = 60 * 60 * 24 * 35 // 35 days retention
const MAX_STORED_HASHES = 2000 // cap per bucket to keep JSON lean

function emptyDayBucket() {
  return {
    site: { pv: 0, uvs: [] },
    clickUvs: [],
    tools: {},
    pages: {},
    countries: {},
    devices: {},
  }
}

function addUnique(list, hash) {
  if (list.includes(hash)) return false
  if (list.length < MAX_STORED_HASHES) {
    list.push(hash)
  }
  return true
}

export async function readLegacyKvClicks(kv) {
  const result = {}
  if (!kv) return result
  await Promise.all(
    TOOL_IDS.map(async (id) => {
      try {
        result[id] = Number((await kv.get(id)) || 0)
      } catch {
        result[id] = 0
      }
    })
  )
  return result
}

export async function recordEventKV(kv, { day, kind, target, visitorHash, country, device }) {
  const key = `${KV_DAY_PREFIX}${day}`
  const shortHash = visitorHash.slice(0, 10)
  let bucket = null
  try {
    bucket = await kv.get(key, { type: 'json' })
  } catch {
    bucket = null
  }
  if (!bucket || typeof bucket !== 'object') {
    bucket = emptyDayBucket()
  }

  if (kind === 'pageview') {
    bucket.site.pv = (bucket.site.pv || 0) + 1
    const isNewSiteVisitor = addUnique(bucket.site.uvs, shortHash)
    if (isNewSiteVisitor) {
      bucket.countries[country] = (bucket.countries[country] || 0) + 1
      bucket.devices[device] = (bucket.devices[device] || 0) + 1
    }

    if (!bucket.pages[target]) {
      bucket.pages[target] = { pv: 0, uvs: [] }
    }
    bucket.pages[target].pv += 1
    addUnique(bucket.pages[target].uvs, shortHash)
  } else if (kind === 'click') {
    if (!bucket.tools[target]) {
      bucket.tools[target] = { pv: 0, uvs: [] }
    }
    bucket.tools[target].pv += 1
    addUnique(bucket.tools[target].uvs, shortHash)
    addUnique(bucket.clickUvs, shortHash)
  }

  await kv.put(key, JSON.stringify(bucket), { expirationTtl: KV_DAY_TTL })
}

export async function queryStatsKV(kv, days = 7) {
  const dayList = getRecentDaysCN(days)
  const today = dayList[dayList.length - 1]

  const [buckets, legacyClicks] = await Promise.all([
    Promise.all(
      dayList.map(async (day) => {
        try {
          const data = await kv.get(`${KV_DAY_PREFIX}${day}`, { type: 'json' })
          return { day, data: data || emptyDayBucket() }
        } catch {
          return { day, data: emptyDayBucket() }
        }
      })
    ),
    readLegacyKvClicks(kv),
  ])

  let siteUv = 0
  let sitePv = 0
  let todayUv = 0
  let todayPv = 0
  let clickUv = 0
  let clickPv = 0

  const toolAcc = {}
  for (const id of TOOL_IDS) {
    toolAcc[id] = { uv: 0, pv: 0 }
  }
  const countryAcc = {}
  const deviceAcc = {}
  const pageAcc = {}

  const dailyTrend = buckets.map(({ day, data }) => {
    const dSiteUv = Array.isArray(data.site?.uvs) ? data.site.uvs.length : 0
    const dSitePv = Number(data.site?.pv || 0)
    const dClickUv = Array.isArray(data.clickUvs) ? data.clickUvs.length : 0
    let dClickPv = 0

    siteUv += dSiteUv
    sitePv += dSitePv
    clickUv += dClickUv

    if (day === today) {
      todayUv = dSiteUv
      todayPv = dSitePv
    }

    for (const id of TOOL_IDS) {
      const t = data.tools?.[id]
      if (t) {
        const tPv = Number(t.pv || 0)
        const tUv = Array.isArray(t.uvs) ? t.uvs.length : 0
        toolAcc[id].pv += tPv
        toolAcc[id].uv += tUv
        dClickPv += tPv
      }
    }
    clickPv += dClickPv

    for (const [c, cnt] of Object.entries(data.countries || {})) {
      countryAcc[c] = (countryAcc[c] || 0) + Number(cnt || 0)
    }
    for (const [dev, cnt] of Object.entries(data.devices || {})) {
      deviceAcc[dev] = (deviceAcc[dev] || 0) + Number(cnt || 0)
    }
    for (const [path, info] of Object.entries(data.pages || {})) {
      if (!pageAcc[path]) pageAcc[path] = { uv: 0, pv: 0 }
      pageAcc[path].pv += Number(info?.pv || 0)
      pageAcc[path].uv += Array.isArray(info?.uvs) ? info.uvs.length : 0
    }

    return {
      day,
      siteUv: dSiteUv,
      sitePv: dSitePv,
      clickUv: dClickUv,
      clickPv: dClickPv,
    }
  })

  const tools = TOOL_IDS.map((id) => {
    const legacy = legacyClicks[id] || 0
    return {
      id,
      uv: toolAcc[id].uv,
      pv: toolAcc[id].pv,
      allTimeUv: toolAcc[id].uv,
      allTimePv: toolAcc[id].pv + legacy,
      legacyPv: legacy,
    }
  }).sort((a, b) => b.uv - a.uv || b.allTimePv - a.allTimePv)

  const countries = Object.entries(countryAcc)
    .map(([code, uv]) => ({ code, uv }))
    .sort((a, b) => b.uv - a.uv)
    .slice(0, 8)

  const devices = Object.entries(deviceAcc)
    .map(([name, uv]) => ({ name, uv }))
    .sort((a, b) => b.uv - a.uv)

  const topPages = Object.entries(pageAcc)
    .map(([path, v]) => ({ path, uv: v.uv, pv: v.pv }))
    .sort((a, b) => b.uv - a.uv || b.pv - a.pv)
    .slice(0, 8)

  return {
    engine: 'kv',
    days: dayList.length,
    today,
    summary: {
      siteUv,
      sitePv,
      todayUv,
      todayPv,
      clickUv,
      clickPv,
    },
    tools,
    dailyTrend,
    countries,
    devices,
    topPages,
  }
}
