import { getApiBase } from '../../server-lib/admin-auth.js'

const PUBLIC_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'public, max-age=30, s-maxage=30',
}

// GET /api/public-stats -> 公开公示数据（全站 24h/7d/累计解析量、成功率、节点池聚合总数；绝不泄露单节点 ID 或隐私信息）
export async function onRequestGet(context) {
  const { env } = context
  const apiBase = getApiBase(env)

  // 1. 优先读取新版自托管 Go 后端的 /api/v1/public/stats
  try {
    const res = await fetch(`${apiBase}/api/v1/public/stats`, { method: 'GET' })
    if (res.ok) {
      const data = await res.json()
      return new Response(
        JSON.stringify({
          ok: true,
          backend_stats_ready: Boolean(data?.parse),
          generated_at: data?.generated_at || new Date().toISOString(),
          pool: data?.pool || {
            online_nodes: 0,
            free_quota_nodes: 0,
            total_gp_balance: 0,
          },
          parse: data?.parse || null,
        }),
        { status: 200, headers: PUBLIC_HEADERS }
      )
    }
  } catch {
    // fall through to health aggregation fallback
  }

  // 2. 旧版 Go 后端尚未部署 /public/stats 时，安全降级：仅聚合节点池总量（不输出任何节点 ID）
  const adminToken = String(env?.ADMIN_TOKEN || '').trim()
  if (adminToken) {
    try {
      const hRes = await fetch(`${apiBase}/api/v1/admin/health`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      })
      if (hRes.ok) {
        const h = await hRes.json()
        const entries = Object.values(h?.nodes || {})
        const freeQuotaNodes = entries.filter((n) => n?.have_free_quota).length
        const totalGpBalance = entries.reduce((sum, n) => sum + (Number(n?.gp_balance) || 0), 0)
        return new Response(
          JSON.stringify({
            ok: true,
            backend_stats_ready: false,
            generated_at: new Date().toISOString(),
            pool: {
              online_nodes: Number(h?.node_count ?? entries.length),
              free_quota_nodes: freeQuotaNodes,
              total_gp_balance: totalGpBalance,
            },
            parse: null,
          }),
          { status: 200, headers: PUBLIC_HEADERS }
        )
      }
    } catch {
      // ignore
    }
  }

  return new Response(
    JSON.stringify({
      ok: true,
      backend_stats_ready: false,
      generated_at: new Date().toISOString(),
      pool: { online_nodes: 0, free_quota_nodes: 0, total_gp_balance: 0 },
      parse: null,
    }),
    { status: 200, headers: PUBLIC_HEADERS }
  )
}
