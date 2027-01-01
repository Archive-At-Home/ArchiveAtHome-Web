import {
  JSON_HEADERS,
  ensureManagementSchema,
  getApiBase,
  getSharedDb,
  verifyAccessByApiKey,
} from '../../../server-lib/admin-auth.js'

// GET /api/stats/nodes -> 仅限「节点拥有者 / 特权用户 / 动态管理员 / CF 固定超管」查看单节点接单量、GP 消耗与实时状态
export async function onRequestGet(context) {
  const { request, env } = context
  const auth = await verifyAccessByApiKey(request, env, { allowPrivileged: true })
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: JSON_HEADERS,
    })
  }

  const adminToken = String(env?.ADMIN_TOKEN || '').trim()
  if (!adminToken) {
    return new Response(
      JSON.stringify({ error: '服务端尚未配置 ADMIN_TOKEN，暂无法拉取节点明细' }),
      { status: 503, headers: JSON_HEADERS }
    )
  }

  // 加载共享 D1 节点归属备注
  const bindingMap = new Map()
  const db = getSharedDb(env)
  if (db) {
    try {
      await ensureManagementSchema(db)
      const bRes = await db
        .prepare('SELECT node_id, owner_tg_id, owner_username, owner_name, note FROM node_bindings')
        .all()
      for (const r of bRes.results || []) {
        bindingMap.set(r.node_id, r)
      }
    } catch {
      // ignore
    }
  }

  const apiBase = getApiBase(env)
  let liveNodes = {}
  let taskStats = []
  let taskStatsReady = false

  // 1. 优先调新版自托管 Go 后端 /api/v1/admin/stats/nodes
  try {
    const res = await fetch(`${apiBase}/api/v1/admin/stats/nodes`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${adminToken}` },
    })
    if (res.ok) {
      const json = await res.json()
      liveNodes = json?.live_nodes || {}
      taskStats = Array.isArray(json?.node_stats) ? json.node_stats : []
      taskStatsReady = true
    }
  } catch {
    // fall through
  }

  // 2. 旧版 Go 后端降级拉取 /api/v1/admin/health
  if (!taskStatsReady) {
    try {
      const hRes = await fetch(`${apiBase}/api/v1/admin/health`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      })
      if (hRes.ok) {
        const h = await hRes.json()
        liveNodes = h?.nodes || {}
      }
    } catch {
      // ignore
    }
  }

  // 合并在线节点 + 历史有接单记录的节点
  const statMap = new Map()
  for (const row of taskStats) {
    statMap.set(row.node_id, row)
  }
  const allNodeIds = new Set([...Object.keys(liveNodes), ...statMap.keys()])

  const nodes = Array.from(allNodeIds).map((nodeId) => {
    const live = liveNodes[nodeId] || null
    const st = statMap.get(nodeId) || null
    const bind = bindingMap.get(nodeId) || null
    const isMine = Boolean(bind && auth.tgId && String(bind.owner_tg_id) === String(auth.tgId))
    return {
      node_id: nodeId,
      online: Boolean(live),
      is_mine: isMine,
      note: bind?.note || bind?.owner_name || null,
      ...(auth.isAdmin && bind?.owner_tg_id ? { owner_tg_id: bind.owner_tg_id } : {}),
      version: live?.version || null,
      gp_balance: live ? Number(live.gp_balance || 0) : null,
      have_free_quota: live ? Boolean(live.have_free_quota) : false,
      gp_cost_willingness: live ? Number(live.gp_cost_willingness || 0) : null,
      paused: Boolean(live?.paused || live?.override?.paused),
      free_quota_only: Boolean(live?.free_quota_only || live?.override?.free_quota_only),
      reported_at: live?.reported_at || null,
      tasks_24h: Number(st?.tasks_24h || 0),
      success_24h: Number(st?.success_24h || 0),
      free_tasks_24h: Number(st?.free_tasks_24h || 0),
      gp_spent_24h: Number(st?.gp_spent_24h || 0),
      tasks_7d: Number(st?.tasks_7d || 0),
      success_7d: Number(st?.success_7d || 0),
      gp_spent_7d: Number(st?.gp_spent_7d || 0),
      tasks_total: Number(st?.tasks_total || 0),
      success_total: Number(st?.success_total || 0),
      gp_spent_total: Number(st?.gp_spent_total || 0),
      last_task_at: st?.last_task_at || null,
    }
  })

  // 在线节点优先，再按 24h 接单量、当前 GP 余额排序
  nodes.sort((a, b) => {
    if (a.online !== b.online) return a.online ? -1 : 1
    if (b.tasks_24h !== a.tasks_24h) return b.tasks_24h - a.tasks_24h
    return (b.gp_balance || 0) - (a.gp_balance || 0)
  })

  return new Response(
    JSON.stringify({
      ok: true,
      role_tier: auth.roleTier,
      task_stats_ready: taskStatsReady,
      generated_at: new Date().toISOString(),
      nodes,
    }),
    { status: 200, headers: JSON_HEADERS }
  )
}
