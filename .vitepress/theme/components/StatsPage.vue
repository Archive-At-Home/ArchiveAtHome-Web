<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  Activity,
  AlertCircle,
  BarChart3,
  Coins,
  Cpu,
  Eye,
  Flame,
  Globe,
  Info,
  Loader2,
  Lock,
  Monitor,
  MousePointerClick,
  RefreshCw,
  Send,
  Server,
  ShieldCheck,
  Smartphone,
  Tablet,
  TrendingUp,
  Users,
} from 'lucide-vue-next'
import SiteFooter from './SiteFooter.vue'
import {
  type DetailedNodeStatItem,
  type PublicStatsResponse,
  getNodeQuotaBadge,
  useAuthStore,
} from '../lib/api'

const {
  state,
  isLoggedIn,
  isSiteAdmin,
  canViewMonitor,
  initAuthFromStorage,
  getPublicStats,
  getDetailedNodeStats,
} = useAuthStore()

interface ToolStat {
  id: string
  uv: number
  pv: number
  allTimeUv: number
  allTimePv: number
  legacyPv: number
}

interface DailyPoint {
  day: string
  siteUv: number
  sitePv: number
  clickUv: number
  clickPv: number
}

interface VisitorStatsResponse {
  engine: 'd1' | 'kv'
  days: number
  today: string
  summary: {
    siteUv: number
    sitePv: number
    todayUv: number
    todayPv: number
    clickUv: number
    clickPv: number
  }
  tools: ToolStat[]
  dailyTrend: DailyPoint[]
  countries: Array<{ code: string; uv: number }>
  devices: Array<{ name: string; uv: number }>
  topPages: Array<{ path: string; uv: number; pv: number }>
}

const TOOL_NAMES: Record<string, string> = {
  'hv-pocket': 'HV Pocket 官网',
  'userscript-install': 'A@H 油猴脚本 (一键安装)',
  'cookie-main': '里站 Cookie 主入口 (ex.xmomo.net)',
  'cookie-backup': '里站 Cookie 备用入口',
  'xmomo-shop': 'xMomo 商店 (@tomomoax_bot)',
}

const PAGE_NAMES: Record<string, string> = {
  '/': '首页',
  '/tools': '工具与资源聚合',
  '/partners': '生态与合作伙伴',
  '/account': '账户控制台',
  '/stats': '全站状态与统计',
  '/admin': '平台管理后台',
  '/docs/guide/overview': '文档 · 平台概览',
  '/docs/guide/node': '文档 · 节点部署',
  '/docs/api/server': '文档 · Server API',
}

const COUNTRY_NAMES: Record<string, string> = {
  CN: '中国大陆',
  HK: '中国香港',
  TW: '中国台湾',
  MO: '中国澳门',
  JP: '日本',
  SG: '新加坡',
  US: '美国',
  KR: '韩国',
  GB: '英国',
  DE: '德国',
  CA: '加拿大',
  AU: '澳大利亚',
  FR: '法国',
  NL: '荷兰',
  MY: '马来西亚',
  ZZ: '未知地区',
}

const DEVICE_LABELS: Record<string, string> = {
  Desktop: '桌面端',
  Mobile: '移动端',
  Tablet: '平板',
}

// Public telemetry
const publicStats = ref<PublicStatsResponse | null>(null)
const loadingPublic = ref(true)
const publicError = ref('')
const chartRange = ref<'24h' | '7d'>('24h')
const hoveredBarIdx = ref<number | null>(null)
const lastUpdated = ref('')
const autoRefresh = ref(false)
let timer: number | undefined

// Privileged / Node-Owner+ detailed telemetry
const detailTab = ref<'nodes' | 'visitors'>('nodes')
const nodeFilter = ref<'all' | 'online' | 'mine'>('all')
const detailedNodes = ref<DetailedNodeStatItem[]>([])
const taskStatsReady = ref(false)
const loadingNodes = ref(false)
const nodesError = ref('')

// Visitor analytics (Cloudflare D1)
const selectedDays = ref<7 | 14 | 30>(7)
const visitorStats = ref<VisitorStatsResponse | null>(null)
const hoveredVisitorDay = ref<DailyPoint | null>(null)
const loadingVisitors = ref(false)
const visitorError = ref('')

const roleTierMeta = computed(() => {
  switch (state.serverRoleTier) {
    case 'root_admin':
      return { label: 'CF 固定超级管理员', badgeClass: 'aah-badge-emerald' }
    case 'admin':
      return { label: '管理员', badgeClass: 'aah-badge-emerald' }
    case 'privileged':
      return { label: '特权用户', badgeClass: 'aah-badge-sky' }
    case 'node_owner':
      return { label: '节点拥有者', badgeClass: 'aah-badge-indigo' }
    default:
      return { label: '公开公示视图', badgeClass: 'aah-badge-indigo' }
  }
})

const parse24hSuccessRate = computed(() => {
  const p = publicStats.value?.parse
  if (!p || !p.tasks_24h) return '—'
  return `${((p.success_24h / p.tasks_24h) * 100).toFixed(1)}%`
})

const activeChartBars = computed(() => {
  const p = publicStats.value?.parse
  if (!p) return []
  if (chartRange.value === '24h') {
    return (p.hourly_24h || []).map((h) => ({
      label: h.hour,
      tasks: h.tasks,
      success: h.success,
      gpSpent: h.gp_spent,
    }))
  }
  return (p.daily_7d || []).map((d) => ({
    label: d.day.slice(5),
    tasks: d.tasks,
    success: d.success,
    gpSpent: d.gp_spent,
  }))
})

const maxChartTasks = computed(() => {
  const m = activeChartBars.value.reduce((acc, b) => Math.max(acc, b.tasks), 0)
  return Math.max(m, 1)
})

const filteredNodes = computed(() => {
  return detailedNodes.value.filter((n) => {
    if (nodeFilter.value === 'online') return n.online
    if (nodeFilter.value === 'mine') return n.is_mine
    return true
  })
})

const totalNodeTasks24h = computed(() =>
  detailedNodes.value.reduce((sum, n) => sum + (n.tasks_24h || 0), 0)
)
const totalNodeGpSpent24h = computed(() =>
  detailedNodes.value.reduce((sum, n) => sum + (n.gp_spent_24h || 0), 0)
)

const totalToolUv = computed(() =>
  (visitorStats.value?.tools || []).reduce((acc, t) => acc + t.uv, 0)
)
const totalCountryUv = computed(() =>
  (visitorStats.value?.countries || []).reduce((acc, c) => acc + c.uv, 0)
)
const totalDeviceUv = computed(() =>
  (visitorStats.value?.devices || []).reduce((acc, d) => acc + d.uv, 0)
)
const visitorCtr = computed(() => {
  const siteUv = visitorStats.value?.summary.siteUv || 0
  const clickUv = visitorStats.value?.summary.clickUv || 0
  if (!siteUv) return '0%'
  return `${Math.min(100, Math.round((clickUv / siteUv) * 100))}%`
})
const maxVisitorTrend = computed(() =>
  Math.max(1, ...(visitorStats.value?.dailyTrend || []).map((d) => Math.max(d.siteUv, d.clickUv)))
)

function fmtNum(v?: number | null) {
  if (v === null || v === undefined) return '—'
  return Number(v).toLocaleString('en-US')
}

/**
 * 尽量保留高精度、占满卡片空间的智能缩放（而非按最大单位激进缩写）：
 * - < 1e7：完整千分位（如 2,347,040）
 * - 1e7 ~ 1e9：用 K（如 12,345.6 K / 850,000 K）
 * - 1e9 ~ 1e12：用 M（如 18,485.5 M）
 * - 1e12 ~ 1e15：用 G（如 12,345.6 G）
 * - >= 1e15：用 T
 */
function fmtCompactNum(v?: number | null) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—'
  const n = Number(v)
  const abs = Math.abs(n)
  if (abs < 1e7) return n.toLocaleString('en-US')

  const tiers = [
    { limit: 1e9, div: 1e3, unit: 'K' },
    { limit: 1e12, div: 1e6, unit: 'M' },
    { limit: 1e15, div: 1e9, unit: 'G' },
    { limit: Infinity, div: 1e12, unit: 'T' },
  ]
  const tier = tiers.find((t) => abs < t.limit) || tiers[tiers.length - 1]
  const scaled = n / tier.div
  const scaledAbs = Math.abs(scaled)
  const digits = scaledAbs >= 100000 ? 0 : scaledAbs >= 10000 ? 1 : 2
  return `${scaled.toLocaleString('en-US', {
    minimumFractionDigits: digits > 0 ? 1 : 0,
    maximumFractionDigits: digits,
  })} ${tier.unit}`
}

function fmtRate(ok: number, total: number) {
  if (!total) return '—'
  return `${((ok / total) * 100).toFixed(1)}%`
}

function getDeviceIcon(name: string) {
  if (name === 'Mobile') return Smartphone
  if (name === 'Tablet') return Tablet
  return Monitor
}

async function loadPublic() {
  loadingPublic.value = true
  publicError.value = ''
  try {
    publicStats.value = await getPublicStats()
    lastUpdated.value = new Date().toLocaleTimeString('zh-CN')
  } catch (err: any) {
    publicError.value = err?.message || '加载全站公示数据失败'
  } finally {
    loadingPublic.value = false
  }
}

async function loadNodeDetails() {
  if (!canViewMonitor.value) return
  loadingNodes.value = true
  nodesError.value = ''
  try {
    const res = await getDetailedNodeStats()
    detailedNodes.value = res.nodes || []
    taskStatsReady.value = Boolean(res.task_stats_ready)
  } catch (err: any) {
    nodesError.value = err?.message || '拉取节点接单明细失败'
  } finally {
    loadingNodes.value = false
  }
}

async function loadVisitorAnalytics() {
  if (!canViewMonitor.value || !state.apiKey) return
  loadingVisitors.value = true
  visitorError.value = ''
  try {
    const res = await fetch(`/api/stats?days=${selectedDays.value}`, {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${state.apiKey}` },
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`)
    visitorStats.value = json
  } catch (err: any) {
    visitorError.value = err?.message || '拉取访客统计失败'
  } finally {
    loadingVisitors.value = false
  }
}

async function refreshAll() {
  const jobs: Promise<any>[] = [loadPublic()]
  if (canViewMonitor.value) {
    jobs.push(loadNodeDetails(), loadVisitorAnalytics())
  }
  await Promise.all(jobs)
}

function toggleAutoRefresh() {
  autoRefresh.value = !autoRefresh.value
  if (autoRefresh.value) {
    timer = window.setInterval(() => refreshAll(), 30000)
  } else if (timer) {
    clearInterval(timer)
    timer = undefined
  }
}

onMounted(async () => {
  initAuthFromStorage()
  await refreshAll()
})

watch(canViewMonitor, (ok) => {
  if (ok) {
    loadNodeDetails()
    loadVisitorAnalytics()
  }
})

watch(selectedDays, () => {
  if (canViewMonitor.value) loadVisitorAnalytics()
})

onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
})
</script>

<template>
  <div class="stats-page">
    <div class="aah-container">
      <!-- 顶部 Hero -->
      <header class="stats-header">
        <div>
          <div class="badge-line">
            <span class="aah-badge aah-badge-emerald">
              <span class="pulse-dot"></span>
              <span>全站实时状态 · 自托管遥测</span>
            </span>
            <span class="aah-badge" :class="roleTierMeta.badgeClass">
              <ShieldCheck :size="12" />
              <span>{{ roleTierMeta.label }}</span>
            </span>
          </div>
          <h1 class="aah-page-title">平台运行与节点统计</h1>
          <p class="aah-page-desc">
            全站解析总量与节点池状态公开透明公示；节点拥有者、特权用户与管理员登录后自动解锁单节点接单量、GP 消耗与访客分析明细。
          </p>
        </div>

        <div class="header-actions">
          <button
            type="button"
            class="aah-btn aah-btn-secondary btn-sm"
            :class="{ 'btn-active': autoRefresh }"
            @click="toggleAutoRefresh"
          >
            <Activity :size="14" />
            <span>{{ autoRefresh ? '自动刷新 30s' : '开启自动刷新' }}</span>
          </button>
          <button
            type="button"
            class="aah-btn aah-btn-primary btn-sm"
            :disabled="loadingPublic || loadingNodes"
            @click="refreshAll"
          >
            <RefreshCw :size="14" :class="{ spin: loadingPublic || loadingNodes }" />
            <span>刷新数据</span>
          </button>
        </div>
      </header>

      <div v-if="publicError" class="aah-alert aah-alert-rose msg-box">
        <AlertCircle :size="16" class="shrink-icon" />
        <span>{{ publicError }}</span>
      </div>

      <!-- ═══════════════════════════════════════════ -->
      <!-- 1. 公开公示区：人人可见                       -->
      <!-- ═══════════════════════════════════════════ -->
      <section class="kpi-grid">
        <div class="aah-card kpi-card kpi-indigo">
          <div class="kpi-top">
            <span class="kpi-label">24 小时解析量</span>
            <Flame :size="16" class="text-indigo" />
          </div>
          <div
            class="kpi-value aah-mono"
            :title="publicStats?.parse ? `精确值：${fmtNum(publicStats.parse.tasks_24h)}` : ''"
          >
            {{ publicStats?.parse ? fmtCompactNum(publicStats.parse.tasks_24h) : '—' }}
          </div>
          <div class="kpi-sub aah-mono">
            <template v-if="publicStats?.parse">
              7 天 {{ fmtCompactNum(publicStats.parse.tasks_7d) }} · 累计 {{ fmtCompactNum(publicStats.parse.tasks_total) }}
            </template>
            <template v-else>待新版 Go 后端上线后自动接入</template>
          </div>
        </div>

        <div class="aah-card kpi-card kpi-emerald">
          <div class="kpi-top">
            <span class="kpi-label">24 小时成功率</span>
            <TrendingUp :size="16" class="text-emerald" />
          </div>
          <div class="kpi-value aah-mono">{{ parse24hSuccessRate }}</div>
          <div class="kpi-sub aah-mono">
            <template v-if="publicStats?.parse">
              免费配额命中 {{ fmtCompactNum(publicStats.parse.free_tasks_24h) }} 次
            </template>
            <template v-else>每 30 秒自动聚合刷新</template>
          </div>
        </div>

        <div class="aah-card kpi-card kpi-sky">
          <div class="kpi-top">
            <span class="kpi-label">在线工作节点</span>
            <Server :size="16" class="text-sky" />
          </div>
          <div class="kpi-value aah-mono">
            {{ publicStats ? fmtNum(publicStats.pool.online_nodes) : '—' }}
          </div>
          <div class="kpi-sub aah-mono">
            其中 {{ publicStats ? fmtNum(publicStats.pool.free_quota_nodes) : '—' }} 台拥有免费配额
          </div>
        </div>

        <div class="aah-card kpi-card kpi-amber">
          <div class="kpi-top">
            <span class="kpi-label">节点池可用 GP 总计</span>
            <Coins :size="16" class="text-amber" />
          </div>
          <div
            class="kpi-value aah-mono"
            :title="publicStats ? `精确值：${fmtNum(publicStats.pool.total_gp_balance)} GP` : ''"
          >
            {{ publicStats ? fmtCompactNum(publicStats.pool.total_gp_balance) : '—' }}
          </div>
          <div class="kpi-sub aah-mono">
            <template v-if="publicStats?.parse">
              24h 全站消耗 {{ fmtCompactNum(publicStats.parse.gp_spent_24h) }} GP
            </template>
            <template v-else>实时节点池余额汇总</template>
          </div>
        </div>
      </section>

      <!-- 公开趋势柱状图 -->
      <section class="aah-card section-card">
        <div class="section-head">
          <div class="section-title">
            <BarChart3 :size="18" class="text-indigo" />
            <h2>全站解析趋势</h2>
            <span v-if="lastUpdated" class="muted-ts aah-mono">更新于 {{ lastUpdated }}</span>
          </div>
          <div class="seg-pills">
            <button
              type="button"
              class="seg-pill"
              :class="{ active: chartRange === '24h' }"
              @click="chartRange = '24h'; hoveredBarIdx = null"
            >
              近 24 小时
            </button>
            <button
              type="button"
              class="seg-pill"
              :class="{ active: chartRange === '7d' }"
              @click="chartRange = '7d'; hoveredBarIdx = null"
            >
              近 7 天
            </button>
          </div>
        </div>

        <div v-if="!publicStats?.parse" class="chart-placeholder">
          <Info :size="18" class="text-indigo shrink-icon" />
          <span>
            当前线上运行的是交接前旧版 Go 后端（仅提供实时节点池汇总）；待你部署新版自托管 Go 后端后，这里会自动呈现按小时 / 按天的真实解析趋势与成功率曲线。
          </span>
        </div>

        <div v-else class="chart-wrap">
          <div class="chart-tooltip aah-mono">
            <template v-if="hoveredBarIdx !== null && activeChartBars[hoveredBarIdx]">
              <span>{{ activeChartBars[hoveredBarIdx].label }}</span>
              <span>· 解析 <b>{{ fmtNum(activeChartBars[hoveredBarIdx].tasks) }}</b></span>
              <span>· 成功 <b>{{ fmtNum(activeChartBars[hoveredBarIdx].success) }}</b></span>
              <span>· 消耗 <b>{{ fmtNum(activeChartBars[hoveredBarIdx].gpSpent) }} GP</b></span>
            </template>
            <template v-else>
              <span>悬停柱体查看各时段精确解析量与 GP 消耗（UTC 时间）</span>
            </template>
          </div>

          <div class="bars-grid" :class="{ 'bars-7d': chartRange === '7d' }">
            <div
              v-for="(bar, idx) in activeChartBars"
              :key="bar.label + idx"
              class="bar-col"
              @mouseenter="hoveredBarIdx = idx"
              @mouseleave="hoveredBarIdx = null"
            >
              <div class="bar-track">
                <div
                  class="bar-fill"
                  :style="{ height: `${Math.max(4, Math.round((bar.tasks / maxChartTasks) * 100))}%` }"
                ></div>
              </div>
              <span class="bar-label aah-mono">{{ bar.label }}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- ═══════════════════════════════════════════ -->
      <!-- 2. 分级权限详情区：节点拥有者及以上可见         -->
      <!-- ═══════════════════════════════════════════ -->
      <template v-if="canViewMonitor">
        <div class="detail-bar">
          <div class="detail-tabs">
            <button
              type="button"
              class="detail-tab"
              :class="{ active: detailTab === 'nodes' }"
              @click="detailTab = 'nodes'"
            >
              <Cpu :size="15" />
              <span>节点接单与消耗明细 ({{ detailedNodes.length }})</span>
            </button>
            <button
              type="button"
              class="detail-tab"
              :class="{ active: detailTab === 'visitors' }"
              @click="detailTab = 'visitors'"
            >
              <Users :size="15" />
              <span>官网访客与入口统计</span>
            </button>
          </div>

          <div v-if="detailTab === 'nodes'" class="seg-pills">
            <button type="button" class="seg-pill" :class="{ active: nodeFilter === 'all' }" @click="nodeFilter = 'all'">
              全部
            </button>
            <button type="button" class="seg-pill" :class="{ active: nodeFilter === 'online' }" @click="nodeFilter = 'online'">
              仅在线
            </button>
            <button type="button" class="seg-pill" :class="{ active: nodeFilter === 'mine' }" @click="nodeFilter = 'mine'">
              仅我的节点
            </button>
          </div>

          <div v-else class="seg-pills">
            <button
              v-for="d in ([7, 14, 30] as const)"
              :key="d"
              type="button"
              class="seg-pill"
              :class="{ active: selectedDays === d }"
              @click="selectedDays = d"
            >
              近 {{ d }} 天
            </button>
          </div>
        </div>

        <!-- 子面板 A: 单节点接单与 GP 消耗明细 -->
        <section v-if="detailTab === 'nodes'" class="aah-card section-card">
          <div class="section-head">
            <div class="section-title">
              <Server :size="18" class="text-emerald" />
              <h2>单节点运营明细</h2>
            </div>
            <div class="node-summary-badges aah-mono">
              <span class="aah-badge aah-badge-indigo">24h 节点接单合计 {{ fmtNum(totalNodeTasks24h) }}</span>
              <span class="aah-badge aah-badge-amber">24h 节点消耗合计 {{ fmtNum(totalNodeGpSpent24h) }} GP</span>
            </div>
          </div>

          <div v-if="!taskStatsReady" class="aah-alert aah-alert-amber msg-box">
            <Info :size="16" class="shrink-icon" />
            <span>
              当前线上旧版 Go 后端仅返回节点实时状态；待新版自托管后端上线后，「24h / 7d / 累计接单量与 GP 消耗」列将自动填充真实 PostgreSQL 统计数据。
            </span>
          </div>
          <div v-if="nodesError" class="aah-alert aah-alert-rose msg-box">
            <AlertCircle :size="16" class="shrink-icon" />
            <span>{{ nodesError }}</span>
          </div>

          <div v-if="loadingNodes" class="empty-box">
            <Loader2 :size="22" class="spin text-indigo" />
            <span>正在加载各节点详细指标…</span>
          </div>
          <div v-else-if="!filteredNodes.length" class="empty-box">
            <Cpu :size="24" />
            <span>当前筛选条件下暂无节点数据</span>
          </div>
          <div v-else class="table-scroll">
            <table class="node-table">
              <thead>
                <tr>
                  <th>节点 / 归属备注</th>
                  <th>实时状态</th>
                  <th class="num-col">24h 接单</th>
                  <th class="num-col">24h 成功率</th>
                  <th class="num-col">24h 消耗 GP</th>
                  <th class="num-col">7 天接单 / 消耗</th>
                  <th class="num-col">累计接单 / 消耗</th>
                  <th class="num-col">当前 GP 余额</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="n in filteredNodes" :key="n.node_id" :class="{ 'row-mine': n.is_mine }">
                  <td>
                    <div class="cell-node">
                      <span class="status-dot" :class="n.online ? (n.paused ? 'dot-amber' : 'dot-green') : 'dot-gray'"></span>
                      <div>
                        <div class="node-name-line">
                          <code class="node-code">{{ n.node_id }}</code>
                          <span v-if="n.is_mine" class="mini-tag tag-mine">我的</span>
                          <span v-if="n.version" class="mini-tag">{{ n.version }}</span>
                        </div>
                        <div v-if="n.note || n.owner_tg_id" class="node-owner-sub">
                          <span>{{ n.note || '—' }}</span>
                          <span v-if="isSiteAdmin && n.owner_tg_id" class="aah-mono"> · TG {{ n.owner_tg_id }}</span>
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div class="status-tags">
                      <span class="aah-badge" :class="n.online ? 'aah-badge-emerald' : 'aah-badge-rose'">
                        {{ n.online ? (n.paused ? '已暂停' : '在线') : '离线' }}
                      </span>
                      <span v-if="n.online" class="aah-badge" :class="getNodeQuotaBadge(n).badgeClass">
                        {{ getNodeQuotaBadge(n).label }}
                      </span>
                    </div>
                  </td>
                  <td class="num-col aah-mono">
                    <strong>{{ taskStatsReady ? fmtNum(n.tasks_24h) : '—' }}</strong>
                    <div v-if="taskStatsReady && n.free_tasks_24h > 0" class="cell-sub">
                      免费 {{ fmtNum(n.free_tasks_24h) }}
                    </div>
                  </td>
                  <td class="num-col aah-mono">{{ taskStatsReady ? fmtRate(n.success_24h, n.tasks_24h) : '—' }}</td>
                  <td class="num-col aah-mono text-amber">
                    {{ taskStatsReady ? fmtNum(n.gp_spent_24h) : '—' }}
                  </td>
                  <td class="num-col aah-mono">
                    <template v-if="taskStatsReady">
                      <div>{{ fmtNum(n.tasks_7d) }} 单</div>
                      <div class="cell-sub">{{ fmtNum(n.gp_spent_7d) }} GP</div>
                    </template>
                    <template v-else>—</template>
                  </td>
                  <td class="num-col aah-mono">
                    <template v-if="taskStatsReady">
                      <div>{{ fmtNum(n.tasks_total) }} 单</div>
                      <div class="cell-sub">{{ fmtNum(n.gp_spent_total) }} GP</div>
                    </template>
                    <template v-else>—</template>
                  </td>
                  <td class="num-col aah-mono">
                    <strong>{{ n.online ? fmtNum(n.gp_balance) : '—' }}</strong>
                    <div v-if="n.online && n.gp_cost_willingness" class="cell-sub">
                      意愿 {{ n.gp_cost_willingness }}/5
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 子面板 B: 官网真实访客与入口点击统计 (Cloudflare D1) -->
        <section v-else class="visitor-section">
          <div v-if="visitorError" class="aah-alert aah-alert-rose msg-box">
            <AlertCircle :size="16" class="shrink-icon" />
            <span>{{ visitorError }}</span>
          </div>

          <div v-if="loadingVisitors" class="aah-card empty-box">
            <Loader2 :size="22" class="spin text-indigo" />
            <span>正在加载官网访客统计…</span>
          </div>

          <template v-else-if="visitorStats">
            <!-- 4 张核心访客 KPI 卡片 -->
            <div class="kpi-grid">
              <div class="aah-card kpi-card kpi-indigo">
                <div class="kpi-top">
                  <span class="kpi-label">全站独立访客 (UV)</span>
                  <Users :size="16" class="text-indigo" />
                </div>
                <div class="kpi-value text-indigo aah-mono">{{ fmtNum(visitorStats.summary.siteUv) }}</div>
                <div class="kpi-sub">
                  今日新增 <strong class="aah-mono">{{ fmtNum(visitorStats.summary.todayUv) }}</strong> 位访客
                </div>
              </div>
              <div class="aah-card kpi-card kpi-sky">
                <div class="kpi-top">
                  <span class="kpi-label">全站页面浏览 (PV)</span>
                  <Eye :size="16" class="text-sky" />
                </div>
                <div class="kpi-value text-sky aah-mono">{{ fmtNum(visitorStats.summary.sitePv) }}</div>
                <div class="kpi-sub">
                  今日浏览 <strong class="aah-mono">{{ fmtNum(visitorStats.summary.todayPv) }}</strong> 次
                </div>
              </div>
              <div class="aah-card kpi-card kpi-emerald">
                <div class="kpi-top">
                  <span class="kpi-label">入口独立点击访客 (UV)</span>
                  <MousePointerClick :size="16" class="text-emerald" />
                </div>
                <div class="kpi-value text-emerald aah-mono">{{ fmtNum(visitorStats.summary.clickUv) }}</div>
                <div class="kpi-sub">
                  总点击 <strong class="aah-mono">{{ fmtNum(visitorStats.summary.clickPv) }}</strong> 次（近 {{ selectedDays }} 天）
                </div>
              </div>
              <div class="aah-card kpi-card kpi-amber">
                <div class="kpi-top">
                  <span class="kpi-label">入口点击转化率</span>
                  <TrendingUp :size="16" class="text-amber" />
                </div>
                <div class="kpi-value text-amber aah-mono">{{ visitorCtr }}</div>
                <div class="kpi-sub">
                  {{ visitorStats.engine === 'd1' ? 'Cloudflare D1 · 匿名日哈希去重' : 'Cloudflare KV · 去重统计' }}
                </div>
              </div>
            </div>

            <!-- 每日真实访客 & 入口点击双柱趋势图 -->
            <section class="aah-card section-card">
              <div class="section-head">
                <div class="section-title">
                  <TrendingUp :size="18" class="text-indigo" />
                  <h2>近 {{ selectedDays }} 天真实访客与入口点击趋势</h2>
                </div>
                <div class="v-legend">
                  <span class="v-legend-item"><i class="v-dot v-dot-indigo"></i>全站 UV</span>
                  <span class="v-legend-item"><i class="v-dot v-dot-emerald"></i>入口点击 UV</span>
                </div>
              </div>

              <div v-if="visitorStats.dailyTrend.length">
                <div class="v-inspector">
                  <template v-if="hoveredVisitorDay">
                    <span class="v-inspector-day aah-mono">{{ hoveredVisitorDay.day }}</span>
                    <span>全站 <strong class="text-indigo aah-mono">{{ fmtNum(hoveredVisitorDay.siteUv) }}</strong> UV / <span class="aah-mono">{{ fmtNum(hoveredVisitorDay.sitePv) }}</span> PV</span>
                    <span>入口点击 <strong class="text-emerald aah-mono">{{ fmtNum(hoveredVisitorDay.clickUv) }}</strong> UV / <span class="aah-mono">{{ fmtNum(hoveredVisitorDay.clickPv) }}</span> PV</span>
                  </template>
                  <template v-else>
                    <span>悬停柱体查看当日全站 UV/PV 与入口点击明细</span>
                  </template>
                </div>

                <div class="v-chart-wrap">
                  <div
                    v-for="d in visitorStats.dailyTrend"
                    :key="d.day"
                    class="v-chart-col"
                    :class="{ active: hoveredVisitorDay?.day === d.day }"
                    @mouseenter="hoveredVisitorDay = d"
                    @mouseleave="hoveredVisitorDay = null"
                  >
                    <div class="v-bars-pair">
                      <div
                        class="v-bar v-bar-indigo"
                        :style="{ height: `${Math.max(4, Math.round((d.siteUv / maxVisitorTrend) * 100))}%` }"
                      ></div>
                      <div
                        class="v-bar v-bar-emerald"
                        :style="{ height: `${Math.max(d.clickUv ? 4 : 0, Math.round((d.clickUv / maxVisitorTrend) * 100))}%` }"
                      ></div>
                    </div>
                    <span class="v-chart-label aah-mono">{{ d.day.slice(5) }}</span>
                  </div>
                </div>
              </div>
              <div v-else class="empty-box">暂无趋势数据</div>
            </section>

            <!-- 工具与商店入口排行（渐变进度条 + UV/PV 徽章） -->
            <section class="aah-card section-card">
              <div class="section-head">
                <div class="section-title">
                  <Flame :size="18" class="text-amber" />
                  <h2>工具与商店入口排行（近 {{ selectedDays }} 天去重 UV）</h2>
                </div>
                <span class="v-hint">按真实独立访客数排序，排除刷点击干扰</span>
              </div>

              <div v-if="!visitorStats.tools.length" class="empty-box">暂无入口点击记录</div>
              <div v-else class="v-rank-list">
                <div v-for="item in visitorStats.tools" :key="item.id" class="v-rank-item">
                  <div class="v-rank-row">
                    <div>
                      <div class="v-rank-name">{{ TOOL_NAMES[item.id] || item.id }}</div>
                      <div class="v-rank-sub aah-mono">
                        {{ item.id }} · 历史累计点击 {{ fmtNum(item.allTimePv) }}
                      </div>
                    </div>
                    <div class="v-rank-metrics">
                      <div class="v-metric-pill v-metric-uv">
                        <span class="v-metric-num aah-mono">{{ fmtNum(item.uv) }}</span>
                        <span class="v-metric-tag">真实 UV</span>
                      </div>
                      <div class="v-metric-pill v-metric-pv">
                        <span class="v-metric-num aah-mono">{{ fmtNum(item.pv) }}</span>
                        <span class="v-metric-tag">点击 PV</span>
                      </div>
                    </div>
                  </div>
                  <div class="v-prog-track">
                    <div
                      class="v-prog-fill"
                      :style="{ width: `${totalToolUv ? Math.round((item.uv / totalToolUv) * 100) : 0}%` }"
                    ></div>
                  </div>
                </div>
              </div>
            </section>

            <!-- 热门页面 + 地区进度条 + 设备进度条 -->
            <div class="v-insights-grid">
              <section class="aah-card section-card">
                <div class="section-head">
                  <div class="section-title">
                    <BarChart3 :size="17" class="text-sky" />
                    <h2>热门页面</h2>
                  </div>
                </div>
                <div v-if="!visitorStats.topPages.length" class="empty-box">暂无页面访问数据</div>
                <div v-else class="v-simple-list">
                  <div v-for="p in visitorStats.topPages" :key="p.path" class="v-simple-row">
                    <div class="v-simple-left">
                      <div class="v-simple-name">{{ PAGE_NAMES[p.path] || p.path }}</div>
                      <div class="v-simple-sub aah-mono">{{ p.path }}</div>
                    </div>
                    <div class="v-simple-right aah-mono">
                      <span class="text-indigo">{{ fmtNum(p.uv) }} UV</span>
                      <span class="v-muted"> / {{ fmtNum(p.pv) }} PV</span>
                    </div>
                  </div>
                </div>
              </section>

              <section class="aah-card section-card">
                <div class="section-head">
                  <div class="section-title">
                    <Globe :size="17" class="text-emerald" />
                    <h2>访客地区分布</h2>
                  </div>
                </div>
                <div v-if="!visitorStats.countries.length" class="empty-box">暂无地区数据</div>
                <div v-else class="v-simple-list">
                  <div v-for="c in visitorStats.countries" :key="c.code" class="v-bar-row">
                    <div class="v-simple-row">
                      <span>{{ COUNTRY_NAMES[c.code] || c.code }} <small class="v-muted aah-mono">({{ c.code }})</small></span>
                      <span class="aah-mono">
                        {{ fmtNum(c.uv) }}
                        <small class="v-muted">
                          ({{ totalCountryUv ? Math.round((c.uv / totalCountryUv) * 100) : 0 }}%)
                        </small>
                      </span>
                    </div>
                    <div class="v-prog-track v-prog-track-sm">
                      <div
                        class="v-prog-fill-emerald"
                        :style="{ width: `${totalCountryUv ? Math.round((c.uv / totalCountryUv) * 100) : 0}%` }"
                      ></div>
                    </div>
                  </div>
                </div>
              </section>

              <section class="aah-card section-card">
                <div class="section-head">
                  <div class="section-title">
                    <Monitor :size="17" class="text-amber" />
                    <h2>访客设备类型</h2>
                  </div>
                </div>
                <div v-if="!visitorStats.devices.length" class="empty-box">暂无设备数据</div>
                <div v-else class="v-simple-list">
                  <div v-for="d in visitorStats.devices" :key="d.name" class="v-bar-row">
                    <div class="v-simple-row">
                      <span class="v-device-name">
                        <component :is="getDeviceIcon(d.name)" :size="15" />
                        <span>{{ DEVICE_LABELS[d.name] || d.name }}</span>
                      </span>
                      <span class="aah-mono">
                        {{ fmtNum(d.uv) }}
                        <small class="v-muted">
                          ({{ totalDeviceUv ? Math.round((d.uv / totalDeviceUv) * 100) : 0 }}%)
                        </small>
                      </span>
                    </div>
                    <div class="v-prog-track v-prog-track-sm">
                      <div
                        class="v-prog-fill-amber"
                        :style="{ width: `${totalDeviceUv ? Math.round((d.uv / totalDeviceUv) * 100) : 0}%` }"
                      ></div>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </template>
        </section>
      </template>

      <!-- 普通访客 / 普通用户权限说明提示条 -->
      <section v-else class="aah-card tier-hint-card">
        <div class="tier-hint-main">
          <Lock :size="18" class="text-indigo shrink-icon" />
          <div>
            <strong>想查看每个节点的接单量、GP 消耗与访客分析明细？</strong>
            <p>
              权限由低到高分级开放：<code>节点拥有者</code> → <code>特权用户</code> → <code>管理员</code> → <code>CF 固定超管</code> 登录后将自动解锁单节点明细与访客统计。
            </p>
          </div>
        </div>
        <a v-if="!isLoggedIn" href="/account" class="aah-btn aah-btn-telegram btn-sm">
          <Send :size="14" />
          <span>立即登录</span>
        </a>
        <a v-else href="/docs/guide/node" class="aah-btn aah-btn-secondary btn-sm">
          <span>成为节点贡献者</span>
        </a>
      </section>
    </div>

    <SiteFooter />
  </div>
</template>

<style scoped>
.stats-page {
  min-height: calc(100vh - 64px);
  padding-top: 28px;
}

.stats-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 24px;
}

.badge-line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.pulse-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: #34d399;
  box-shadow: 0 0 10px #34d399;
}

.header-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.btn-sm {
  padding: 8px 13px;
  font-size: 13px;
}

.btn-active {
  border-color: rgba(52, 211, 153, 0.55) !important;
  color: #6ee7b7 !important;
}

.msg-box {
  margin-bottom: 16px;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 20px;
}

.kpi-card {
  padding: 18px 20px;
  position: relative;
  overflow: hidden;
}

.kpi-indigo { border-color: rgba(99, 102, 241, 0.28); }
.kpi-emerald { border-color: rgba(16, 185, 129, 0.28); }
.kpi-sky { border-color: rgba(56, 189, 248, 0.28); }
.kpi-amber { border-color: rgba(245, 158, 11, 0.28); }

.kpi-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.kpi-label {
  font-size: 13px;
  color: #94a3b8;
  font-weight: 500;
}

.kpi-value {
  font-size: clamp(22px, 2.2vw, 28px);
  font-weight: 800;
  color: #f8fafc;
  letter-spacing: -0.02em;
  line-height: 1.15;
  white-space: nowrap;
}

.kpi-sub {
  margin-top: 8px;
  font-size: 12px;
  color: #64748b;
}

.section-card {
  padding: 20px 22px;
  margin-bottom: 20px;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 16px;
}

.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.section-title h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #f8fafc;
}

.muted-ts {
  font-size: 11px;
  color: #64748b;
  margin-left: 6px;
}

.seg-pills {
  display: inline-flex;
  gap: 4px;
  padding: 3px;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.8);
  border: 1px solid rgba(148, 163, 184, 0.16);
}

.seg-pill {
  padding: 5px 11px;
  border-radius: 7px;
  border: 0;
  background: transparent;
  color: #94a3b8;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.seg-pill.active {
  background: rgba(99, 102, 241, 0.24);
  color: #e0e7ff;
}

.chart-placeholder {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 18px;
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.55);
  border: 1px dashed rgba(148, 163, 184, 0.22);
  color: #94a3b8;
  font-size: 13px;
  line-height: 1.6;
}

.chart-tooltip {
  font-size: 12px;
  color: #cbd5e1;
  margin-bottom: 12px;
  min-height: 18px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.bars-grid {
  display: grid;
  grid-template-columns: repeat(24, minmax(0, 1fr));
  gap: 6px;
  align-items: end;
  height: 168px;
}

.bars-grid.bars-7d {
  grid-template-columns: repeat(auto-fit, minmax(36px, 1fr));
  gap: 12px;
}

.bar-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  height: 100%;
  cursor: pointer;
}

.bar-track {
  flex: 1;
  width: 100%;
  display: flex;
  align-items: flex-end;
  background: rgba(15, 23, 42, 0.5);
  border-radius: 6px;
  overflow: hidden;
  padding: 2px;
}

.bar-fill {
  width: 100%;
  border-radius: 4px;
  background: linear-gradient(180deg, #818cf8 0%, #4f46e5 100%);
  transition: height 0.25s ease, filter 0.15s ease;
}

.bar-fill-emerald {
  background: linear-gradient(180deg, #34d399 0%, #059669 100%);
}

.bar-col:hover .bar-fill {
  filter: brightness(1.25);
}

.bar-label {
  font-size: 10px;
  color: #64748b;
  white-space: nowrap;
}

.detail-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin: 26px 0 14px;
}

.detail-tabs {
  display: inline-flex;
  gap: 8px;
  flex-wrap: wrap;
}

.detail-tab {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 9px 14px;
  border-radius: 11px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  background: rgba(15, 23, 42, 0.7);
  color: #94a3b8;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.detail-tab.active {
  background: rgba(99, 102, 241, 0.2);
  border-color: rgba(129, 140, 248, 0.5);
  color: #ffffff;
}

.node-summary-badges {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.table-scroll {
  overflow-x: auto;
}

.node-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.node-table th {
  text-align: left;
  padding: 10px 12px;
  color: #94a3b8;
  font-weight: 600;
  font-size: 12px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.16);
  white-space: nowrap;
}

.node-table td {
  padding: 12px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.08);
  color: #e2e8f0;
  vertical-align: middle;
}

.node-table tr:hover td {
  background: rgba(99, 102, 241, 0.06);
}

.row-mine td {
  background: rgba(16, 185, 129, 0.06);
}

.num-col {
  text-align: right !important;
  white-space: nowrap;
}

.cell-node {
  display: flex;
  align-items: center;
  gap: 10px;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  flex-shrink: 0;
}

.dot-green { background: #34d399; box-shadow: 0 0 8px rgba(52, 211, 153, 0.7); }
.dot-amber { background: #fbbf24; }
.dot-gray { background: #64748b; }

.node-name-line {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.node-code {
  font-size: 13px;
  font-weight: 700;
  color: #f8fafc;
}

.mini-tag {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.14);
  color: #cbd5e1;
}

.tag-mine {
  background: rgba(16, 185, 129, 0.2);
  color: #6ee7b7;
  font-weight: 700;
}

.node-owner-sub {
  font-size: 12px;
  color: #94a3b8;
  margin-top: 2px;
}

.status-tags {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
}

.cell-sub {
  font-size: 11px;
  color: #64748b;
  margin-top: 2px;
}

.v-hint,
.v-muted {
  font-size: 12px;
  color: #64748b;
}

.v-legend {
  display: flex;
  gap: 14px;
  font-size: 12px;
  color: #94a3b8;
}

.v-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.v-dot {
  width: 9px;
  height: 9px;
  border-radius: 3px;
  display: inline-block;
}

.v-dot-indigo { background: #6366f1; }
.v-dot-emerald { background: #10b981; }

.v-inspector {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  padding: 10px 14px;
  border-radius: 12px;
  background: rgba(2, 6, 23, 0.58);
  border: 1px solid rgba(148, 163, 184, 0.14);
  font-size: 13px;
  color: #94a3b8;
  margin-bottom: 16px;
}

.v-inspector-day {
  color: #f8fafc;
  font-weight: 700;
}

.v-chart-wrap {
  display: flex;
  align-items: flex-end;
  gap: 6px;
  height: 180px;
  padding-top: 12px;
  overflow-x: auto;
}

.v-chart-col {
  flex: 1 0 28px;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  cursor: pointer;
  padding: 4px 2px;
  border-radius: 8px;
  transition: background 0.15s ease;
}

.v-chart-col:hover,
.v-chart-col.active {
  background: rgba(99, 102, 241, 0.1);
}

.v-bars-pair {
  flex: 1;
  width: 100%;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 3px;
}

.v-bar {
  width: 10px;
  max-width: 42%;
  border-radius: 4px 4px 2px 2px;
  transition: height 0.3s ease;
}

.v-bar-indigo { background: linear-gradient(180deg, #818cf8, #4f46e5); }
.v-bar-emerald { background: linear-gradient(180deg, #34d399, #059669); }

.v-chart-label {
  font-size: 11px;
  color: #64748b;
  white-space: nowrap;
}

.v-chart-col.active .v-chart-label {
  color: #e2e8f0;
}

.v-rank-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.v-rank-item {
  background: rgba(2, 6, 23, 0.55);
  border: 1px solid rgba(148, 163, 184, 0.14);
  border-radius: 14px;
  padding: 16px;
}

.v-rank-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.v-rank-name {
  font-weight: 700;
  color: #f8fafc;
}

.v-rank-sub {
  font-size: 12px;
  color: #64748b;
  margin-top: 3px;
}

.v-rank-metrics {
  display: flex;
  gap: 10px;
}

.v-metric-pill {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 10px;
  font-size: 12px;
}

.v-metric-uv {
  background: rgba(16, 185, 129, 0.14);
  border: 1px solid rgba(16, 185, 129, 0.28);
  color: #6ee7b7;
}

.v-metric-pv {
  background: rgba(99, 102, 241, 0.14);
  border: 1px solid rgba(99, 102, 241, 0.26);
  color: #a5b4fc;
}

.v-metric-num {
  font-size: 15px;
  font-weight: 700;
}

.v-metric-tag {
  font-size: 11px;
  opacity: 0.85;
}

.v-prog-track {
  width: 100%;
  height: 8px;
  border-radius: 999px;
  background: rgba(51, 65, 85, 0.55);
  overflow: hidden;
}

.v-prog-track-sm {
  height: 6px;
}

.v-prog-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #10b981, #6366f1);
  transition: width 0.35s ease;
}

.v-prog-fill-emerald {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #34d399, #059669);
  transition: width 0.35s ease;
}

.v-prog-fill-amber {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #fbbf24, #d97706);
  transition: width 0.35s ease;
}

.v-insights-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
  gap: 18px;
  margin-bottom: 20px;
}

.v-insights-grid .section-card {
  margin-bottom: 0;
}

.v-simple-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.v-bar-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.v-simple-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
  color: #e2e8f0;
}

.v-simple-left { min-width: 0; }
.v-simple-name { font-weight: 600; color: #f8fafc; }
.v-simple-sub { font-size: 11px; color: #64748b; }
.v-simple-right { white-space: nowrap; font-size: 12px; }
.v-device-name { display: inline-flex; align-items: center; gap: 7px; }

.tier-hint-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 14px;
  padding: 18px 22px;
  margin-bottom: 24px;
}

.tier-hint-main {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.tier-hint-main strong {
  display: block;
  font-size: 14px;
  color: #f8fafc;
}

.tier-hint-main p {
  margin: 4px 0 0;
  font-size: 13px;
  color: #94a3b8;
}

.empty-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 36px 16px;
  color: #94a3b8;
  font-size: 13px;
}

.text-indigo { color: #818cf8; }
.text-emerald { color: #34d399; }
.text-sky { color: #38bdf8; }
.text-amber { color: #fbbf24; }
.shrink-icon { flex-shrink: 0; }
.spin { animation: spin 1s linear infinite; }

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 960px) {
  .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .two-col-grid { grid-template-columns: 1fr; }
  .bars-grid:not(.bars-7d) .bar-label:nth-child(odd) { opacity: 0; }
}

@media (max-width: 600px) {
  .kpi-grid { grid-template-columns: 1fr; }
}
</style>
