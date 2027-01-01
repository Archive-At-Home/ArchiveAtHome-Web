<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  Activity,
  AlertCircle,
  BarChart3,
  Database,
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
  ShieldCheck,
  Smartphone,
  Tablet,
  TrendingUp,
  Users,
} from 'lucide-vue-next'
import SiteFooter from './SiteFooter.vue'
import { useAuthStore } from '../lib/api'

const { state, isLoggedIn, isSiteAdmin, canViewMonitor, initAuthFromStorage } = useAuthStore()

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

interface StatsResponse {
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
  'cookie-main': '里站 Cookie 主入口 (ex.xmomo.net)',
  'cookie-backup': '里站 Cookie 备用入口',
  'xmomo-shop': 'xMomo 商店 (shop.xmomo.net)',
}

const PAGE_NAMES: Record<string, string> = {
  '/': '首页',
  '/tools': '工具与资源聚合',
  '/account': '账户控制台',
  '/stats': '数据分析面板',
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

const selectedDays = ref<7 | 14 | 30>(7)
const stats = ref<StatsResponse | null>(null)
const loading = ref(true)
const error = ref('')
const autoRefresh = ref(false)
const lastUpdated = ref('')
const hoveredDay = ref<DailyPoint | null>(null)
let timer: number | undefined

const maxTrendValue = computed(() => {
  const list = stats.value?.dailyTrend || []
  const max = list.reduce((m, item) => Math.max(m, item.siteUv, item.clickUv), 0)
  return Math.max(max, 1)
})

const totalToolUv = computed(() =>
  (stats.value?.tools || []).reduce((acc, t) => acc + t.uv, 0)
)

const totalCountryUv = computed(() =>
  (stats.value?.countries || []).reduce((acc, c) => acc + c.uv, 0)
)

const totalDeviceUv = computed(() =>
  (stats.value?.devices || []).reduce((acc, d) => acc + d.uv, 0)
)

const clickThroughRate = computed(() => {
  const siteUv = stats.value?.summary.siteUv || 0
  const clickUv = stats.value?.summary.clickUv || 0
  if (!siteUv) return '0%'
  return `${Math.min(100, Math.round((clickUv / siteUv) * 100))}%`
})

const engineLabel = computed(() => {
  if (!stats.value) return '等待数据连接'
  return stats.value.engine === 'd1'
    ? 'Cloudflare D1（免费高配版）'
    : 'Cloudflare KV（自动兼容版）'
})

function formatShortDay(day: string) {
  return day.slice(5)
}

function getDeviceIcon(name: string) {
  if (name === 'Mobile') return Smartphone
  if (name === 'Tablet') return Tablet
  return Monitor
}

async function loadStats() {
  if (!canViewMonitor.value) return
  loading.value = true
  error.value = ''
  try {
    const headers: Record<string, string> = {}
    if (state.apiKey) {
      headers.Authorization = `Bearer ${state.apiKey}`
    }
    if (state.apiBase) {
      headers['X-Api-Base'] = state.apiBase
    }
    const res = await fetch(`/api/stats?days=${selectedDays.value}`, {
      cache: 'no-store',
      headers,
    })
    const json = await res.json().catch(() => null)
    if (res.status === 401 || res.status === 403) {
      throw new Error(json?.error || '无权限访问统计接口，请使用管理员或特权用户账号登录。')
    }
    if (!res.ok || !json || json.error) {
      throw new Error(json?.error || `HTTP ${res.status}`)
    }
    stats.value = json as StatsResponse
    lastUpdated.value = new Date().toLocaleTimeString('zh-CN')
    if (stats.value.dailyTrend.length) {
      hoveredDay.value = stats.value.dailyTrend[stats.value.dailyTrend.length - 1]
    }
  } catch (err: any) {
    error.value =
      err?.message && (err.message.includes('权限') || err.message.includes('Admin'))
        ? err.message
        : '当前环境未连接到 Cloudflare Pages Functions（部署到 Cloudflare Pages 并绑定免费 D1 数据库 ANALYTICS_DB 或沿用 CLICKS KV 后，将自动采集并展示真实访客数据）。'
  } finally {
    loading.value = false
  }
}

function selectRange(days: 7 | 14 | 30) {
  if (selectedDays.value === days) return
  selectedDays.value = days
  loadStats()
}

function toggleAutoRefresh() {
  autoRefresh.value = !autoRefresh.value
  if (timer) {
    window.clearInterval(timer)
    timer = undefined
  }
  if (autoRefresh.value) {
    timer = window.setInterval(loadStats, 15000)
  }
}

onMounted(() => {
  initAuthFromStorage()
  if (canViewMonitor.value) {
    loadStats()
  } else {
    loading.value = false
  }
})

watch(canViewMonitor, (allowed) => {
  if (allowed) {
    loadStats()
  }
})

onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer)
})
</script>

<template>
  <div>
    <div v-if="!canViewMonitor" class="aah-container-narrow">
      <div class="gate-hero">
        <span class="aah-badge aah-badge-rose">
          <Lock :size="13" />
          <span>访问受限</span>
        </span>
        <h1 class="aah-page-title">访客统计仅限管理员与特权用户查看</h1>
        <p class="aah-page-desc">
          为保护站点运营数据，统计面板与接口仅对白名单内的管理员和特权用户开放。
        </p>
      </div>

      <div class="aah-card gate-card">
        <div v-if="state.loading" class="gate-loading">
          <Loader2 :size="20" class="spin text-indigo" />
          <span>正在验证账号权限…</span>
        </div>
        <template v-else-if="isLoggedIn">
          <div class="aah-alert aah-alert-rose">
            <AlertCircle :size="17" class="shrink-icon" />
            <span>
              当前登录账号（{{ state.user?.nickname || state.user?.id }}
              <template v-if="state.user?.telegram_id">，TG ID: {{ state.user.telegram_id }}</template>
              ）不在管理员或特权用户白名单中。
            </span>
          </div>
          <a href="/account" class="aah-btn aah-btn-secondary gate-btn">返回账户控制台</a>
        </template>
        <template v-else>
          <p class="gate-tip">
            请先前往账户中心使用已授权的账号完成登录。
          </p>
          <a href="/account" class="aah-btn aah-btn-telegram gate-btn">
            <Send :size="16" />
            <span>前往登录</span>
          </a>
        </template>
      </div>
    </div>

    <div v-else class="aah-container">
      <div class="stats-header">
        <div>
          <div class="badge-row">
            <span class="aah-badge" :class="isSiteAdmin ? 'aah-badge-emerald' : 'aah-badge-sky'">
              <ShieldCheck :size="13" />
              <span>{{ isSiteAdmin ? '管理员' : '特权用户 · 只读' }}</span>
            </span>
            <span class="aah-badge aah-badge-indigo">
              <Database :size="13" />
              <span>{{ engineLabel }}</span>
            </span>
            <span class="aah-badge aah-badge-emerald">
              <ShieldCheck :size="13" />
              <span>真实 UV 去重 · 无 Cookie · 自动过滤爬虫</span>
            </span>
          </div>
          <h1 class="aah-page-title">真实访客与入口分析</h1>
          <p class="aah-page-desc">
            基于 Cloudflare 边缘网络匿名日哈希（SHA-256）去重，自动屏蔽爬虫与重复刷新，准确区分真实独立访客（UV）与总点击（PV）。
          </p>
        </div>

        <div class="header-controls">
          <div class="range-group" role="group" aria-label="时间范围">
            <button
              v-for="d in ([7, 14, 30] as const)"
              :key="d"
              type="button"
              class="range-btn"
              :class="{ active: selectedDays === d }"
              @click="selectRange(d)"
            >
              近 {{ d }} 天
            </button>
          </div>

          <button type="button" class="aah-btn aah-btn-secondary" @click="toggleAutoRefresh">
            <Activity :size="15" />
            <span>{{ autoRefresh ? '自动刷新：开' : '自动刷新：关' }}</span>
          </button>

          <button type="button" class="aah-btn aah-btn-primary" :disabled="loading" @click="loadStats">
            <RefreshCw :size="15" :class="{ spin: loading }" />
            <span>刷新</span>
          </button>
        </div>
      </div>

      <div v-if="error" class="aah-alert aah-alert-amber notice-box">
        <AlertCircle :size="18" class="shrink-icon" />
        <span>{{ error }}</span>
      </div>

      <!-- 4 张核心 KPI 卡片 -->
      <div class="kpi-grid">
        <div class="aah-card kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">全站独立访客 (UV)</span>
            <Users :size="17" class="text-indigo" />
          </div>
          <div class="kpi-value text-indigo aah-mono">{{ stats?.summary.siteUv ?? 0 }}</div>
          <div class="kpi-sub">
            今日新增 <strong class="aah-mono">{{ stats?.summary.todayUv ?? 0 }}</strong> 位访客
          </div>
        </div>

        <div class="aah-card kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">全站页面浏览 (PV)</span>
            <Eye :size="17" class="text-sky" />
          </div>
          <div class="kpi-value text-sky aah-mono">{{ stats?.summary.sitePv ?? 0 }}</div>
          <div class="kpi-sub">
            今日浏览 <strong class="aah-mono">{{ stats?.summary.todayPv ?? 0 }}</strong> 次
          </div>
        </div>

        <div class="aah-card kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">入口独立点击访客 (UV)</span>
            <MousePointerClick :size="17" class="text-emerald" />
          </div>
          <div class="kpi-value text-emerald aah-mono">{{ stats?.summary.clickUv ?? 0 }}</div>
          <div class="kpi-sub">
            总点击 <strong class="aah-mono">{{ stats?.summary.clickPv ?? 0 }}</strong> 次（近 {{ selectedDays }} 天）
          </div>
        </div>

        <div class="aah-card kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">入口点击转化率</span>
            <TrendingUp :size="17" class="text-amber" />
          </div>
          <div class="kpi-value text-amber aah-mono">{{ clickThroughRate }}</div>
          <div class="kpi-sub">
            {{ lastUpdated ? `更新于 ${lastUpdated}` : '点击 UV / 全站 UV' }}
          </div>
        </div>
      </div>

      <!-- 每日趋势图 -->
      <section class="aah-card panel-card">
        <div class="panel-head">
          <div class="panel-title">
            <TrendingUp :size="18" class="text-indigo" />
            <h2>近 {{ selectedDays }} 天真实访客趋势</h2>
          </div>
          <div class="legend">
            <span class="legend-item"><i class="dot dot-indigo"></i>全站 UV</span>
            <span class="legend-item"><i class="dot dot-emerald"></i>入口点击 UV</span>
          </div>
        </div>

        <div v-if="hoveredDay" class="trend-inspector">
          <span class="aah-mono inspector-day">{{ hoveredDay.day }}</span>
          <span>全站 UV <strong class="text-indigo aah-mono">{{ hoveredDay.siteUv }}</strong></span>
          <span>全站 PV <strong class="text-sky aah-mono">{{ hoveredDay.sitePv }}</strong></span>
          <span>入口点击 UV <strong class="text-emerald aah-mono">{{ hoveredDay.clickUv }}</strong></span>
          <span>入口点击 PV <strong class="text-amber aah-mono">{{ hoveredDay.clickPv }}</strong></span>
        </div>

        <div v-if="stats?.dailyTrend?.length" class="chart-wrap">
          <div
            v-for="item in stats.dailyTrend"
            :key="item.day"
            class="chart-col"
            :class="{ active: hoveredDay?.day === item.day }"
            @mouseenter="hoveredDay = item"
            @click="hoveredDay = item"
          >
            <div class="bars-pair">
              <div
                class="bar bar-indigo"
                :style="{ height: `${Math.max(4, Math.round((item.siteUv / maxTrendValue) * 100))}%` }"
                :title="`${item.day} 全站 UV: ${item.siteUv}`"
              ></div>
              <div
                class="bar bar-emerald"
                :style="{ height: `${Math.max(4, Math.round((item.clickUv / maxTrendValue) * 100))}%` }"
                :title="`${item.day} 入口点击 UV: ${item.clickUv}`"
              ></div>
            </div>
            <span class="chart-label aah-mono">{{ formatShortDay(item.day) }}</span>
          </div>
        </div>

        <div v-else class="empty-state">
          <BarChart3 :size="26" />
          <p>暂无趋势数据</p>
        </div>
      </section>

      <!-- 工具入口排行（UV 优先 + PV 对比 + 历史累计） -->
      <section class="aah-card panel-card">
        <div class="panel-head">
          <div class="panel-title">
            <Flame :size="18" class="text-amber" />
            <h2>工具与商店入口排行（近 {{ selectedDays }} 天去重 UV）</h2>
          </div>
          <span class="panel-hint">按真实独立访客数排序，排除刷点击干扰</span>
        </div>

        <div v-if="!stats?.tools?.length" class="empty-state">
          <BarChart3 :size="26" />
          <p>暂无入口点击记录</p>
        </div>

        <div v-else class="rank-list">
          <div v-for="item in stats.tools" :key="item.id" class="rank-item">
            <div class="rank-row">
              <div>
                <div class="rank-name">{{ TOOL_NAMES[item.id] || item.id }}</div>
                <div class="rank-sub aah-mono">
                  {{ item.id }} · 历史累计点击 {{ item.allTimePv }}
                </div>
              </div>
              <div class="rank-metrics">
                <div class="metric-pill metric-uv">
                  <span class="metric-num aah-mono">{{ item.uv }}</span>
                  <span class="metric-tag">真实 UV</span>
                </div>
                <div class="metric-pill metric-pv">
                  <span class="metric-num aah-mono">{{ item.pv }}</span>
                  <span class="metric-tag">点击 PV</span>
                </div>
              </div>
            </div>
            <div class="bar-track">
              <div
                class="bar-fill"
                :style="{ width: `${totalToolUv ? Math.round((item.uv / totalToolUv) * 100) : 0}%` }"
              ></div>
            </div>
          </div>
        </div>
      </section>

      <!-- 热门页面 + 地区 + 设备 -->
      <div class="insights-grid">
        <section class="aah-card panel-card">
          <div class="panel-head">
            <div class="panel-title">
              <BarChart3 :size="17" class="text-sky" />
              <h2>热门页面</h2>
            </div>
          </div>
          <div v-if="!stats?.topPages?.length" class="empty-small">暂无页面访问数据</div>
          <div v-else class="simple-list">
            <div v-for="p in stats.topPages" :key="p.path" class="simple-row">
              <div class="simple-left">
                <div class="simple-name">{{ PAGE_NAMES[p.path] || p.path }}</div>
                <div class="simple-sub aah-mono">{{ p.path }}</div>
              </div>
              <div class="simple-right aah-mono">
                <span class="text-indigo">{{ p.uv }} UV</span>
                <span class="muted"> / {{ p.pv }} PV</span>
              </div>
            </div>
          </div>
        </section>

        <section class="aah-card panel-card">
          <div class="panel-head">
            <div class="panel-title">
              <Globe :size="17" class="text-emerald" />
              <h2>访客地区分布</h2>
            </div>
          </div>
          <div v-if="!stats?.countries?.length" class="empty-small">暂无地区数据</div>
          <div v-else class="simple-list">
            <div v-for="c in stats.countries" :key="c.code" class="simple-bar-row">
              <div class="simple-row">
                <span>{{ COUNTRY_NAMES[c.code] || c.code }} <small class="muted aah-mono">({{ c.code }})</small></span>
                <span class="aah-mono">
                  {{ c.uv }}
                  <small class="muted">
                    ({{ totalCountryUv ? Math.round((c.uv / totalCountryUv) * 100) : 0 }}%)
                  </small>
                </span>
              </div>
              <div class="bar-track bar-track-sm">
                <div
                  class="bar-fill-emerald"
                  :style="{ width: `${totalCountryUv ? Math.round((c.uv / totalCountryUv) * 100) : 0}%` }"
                ></div>
              </div>
            </div>
          </div>
        </section>

        <section class="aah-card panel-card">
          <div class="panel-head">
            <div class="panel-title">
              <Monitor :size="17" class="text-amber" />
              <h2>访客设备类型</h2>
            </div>
          </div>
          <div v-if="!stats?.devices?.length" class="empty-small">暂无设备数据</div>
          <div v-else class="simple-list">
            <div v-for="d in stats.devices" :key="d.name" class="simple-bar-row">
              <div class="simple-row">
                <span class="device-name">
                  <component :is="getDeviceIcon(d.name)" :size="15" />
                  <span>{{ DEVICE_LABELS[d.name] || d.name }}</span>
                </span>
                <span class="aah-mono">
                  {{ d.uv }}
                  <small class="muted">
                    ({{ totalDeviceUv ? Math.round((d.uv / totalDeviceUv) * 100) : 0 }}%)
                  </small>
                </span>
              </div>
              <div class="bar-track bar-track-sm">
                <div
                  class="bar-fill-amber"
                  :style="{ width: `${totalDeviceUv ? Math.round((d.uv / totalDeviceUv) * 100) : 0}%` }"
                ></div>
              </div>
            </div>
          </div>
        </section>
      </div>

      <!-- 免费升级 Cloudflare D1 提示（仅在非 D1 时展示） -->
      <div v-if="!stats || stats.engine !== 'd1'" class="aah-alert aah-alert-indigo upgrade-tip">
        <Info :size="18" class="shrink-icon" />
        <div>
          <strong>免费提升 100 倍写入额度：</strong>
          当前已自动兼容你原有的 KV（免费 1,000 次写入/天）。在 Cloudflare 控制台免费创建一个 <strong>D1 数据库</strong>，并在 Pages 设置 → 绑定中添加变量名 <code>ANALYTICS_DB</code> 后，系统将自动建表并无缝切换到 D1（免费 <strong>100,000 次写入/天</strong>、跨天精确去重）。
        </div>
      </div>
    </div>

    <SiteFooter />
  </div>
</template>

<style scoped>
.stats-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 24px;
}

.gate-hero {
  text-align: center;
  max-width: 560px;
  margin: 0 auto 24px;
}

.gate-hero .aah-page-desc {
  margin: 0 auto;
}

.gate-card {
  max-width: 480px;
  margin: 0 auto;
  padding: 26px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.gate-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 14px 0;
  color: #94a3b8;
  font-size: 14px;
}

.gate-tip {
  font-size: 14px;
  line-height: 1.65;
  color: #94a3b8;
  text-align: center;
  margin: 0;
}

.gate-btn {
  width: 100%;
  padding: 12px;
}

.badge-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.header-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.range-group {
  display: inline-flex;
  padding: 4px;
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.18);
}

.range-btn {
  padding: 6px 12px;
  border-radius: 8px;
  border: 0;
  background: transparent;
  color: #94a3b8;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.16s ease;
}

.range-btn:hover {
  color: #f8fafc;
}

.range-btn.active {
  background: rgba(99, 102, 241, 0.24);
  color: #ffffff;
}

.notice-box,
.upgrade-tip {
  margin-bottom: 22px;
}

.shrink-icon {
  flex-shrink: 0;
  margin-top: 2px;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
  margin-bottom: 20px;
}

.kpi-card {
  padding: 20px 22px;
}

.kpi-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.kpi-label {
  font-size: 13px;
  color: #94a3b8;
  font-weight: 600;
}

.kpi-value {
  font-size: 32px;
  font-weight: 800;
  line-height: 1.15;
  margin-bottom: 6px;
}

.kpi-sub {
  font-size: 12px;
  color: #64748b;
}

.kpi-sub strong {
  color: #cbd5e1;
}

.text-indigo {
  color: #818cf8;
}

.text-sky {
  color: #38bdf8;
}

.text-emerald {
  color: #34d399;
}

.text-amber {
  color: #fbbf24;
}

.muted {
  color: #64748b;
}

.panel-card {
  padding: 22px 24px;
  margin-bottom: 20px;
}

.panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 18px;
}

.panel-title {
  display: flex;
  align-items: center;
  gap: 9px;
}

.panel-title h2 {
  font-size: 17px;
  font-weight: 700;
  margin: 0;
  color: #f8fafc;
}

.panel-hint {
  font-size: 12px;
  color: #64748b;
}

.legend {
  display: flex;
  gap: 14px;
  font-size: 12px;
  color: #94a3b8;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.dot {
  width: 9px;
  height: 9px;
  border-radius: 3px;
  display: inline-block;
}

.dot-indigo {
  background: #6366f1;
}

.dot-emerald {
  background: #10b981;
}

.trend-inspector {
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

.inspector-day {
  color: #f8fafc;
  font-weight: 700;
}

.chart-wrap {
  display: flex;
  align-items: flex-end;
  gap: 6px;
  height: 180px;
  padding-top: 12px;
  overflow-x: auto;
}

.chart-col {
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

.chart-col:hover,
.chart-col.active {
  background: rgba(99, 102, 241, 0.1);
}

.bars-pair {
  flex: 1;
  width: 100%;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 3px;
}

.bar {
  width: 10px;
  max-width: 42%;
  border-radius: 4px 4px 2px 2px;
  transition: height 0.3s ease;
}

.bar-indigo {
  background: linear-gradient(180deg, #818cf8, #4f46e5);
}

.bar-emerald {
  background: linear-gradient(180deg, #34d399, #059669);
}

.chart-label {
  font-size: 11px;
  color: #64748b;
  white-space: nowrap;
}

.chart-col.active .chart-label {
  color: #e2e8f0;
}

.empty-state,
.empty-small {
  text-align: center;
  padding: 34px 16px;
  color: #64748b;
  font-size: 14px;
}

.empty-small {
  padding: 20px 10px;
}

.rank-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.rank-item {
  background: rgba(2, 6, 23, 0.55);
  border: 1px solid rgba(148, 163, 184, 0.14);
  border-radius: 14px;
  padding: 16px;
}

.rank-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.rank-name {
  font-weight: 700;
  color: #f8fafc;
}

.rank-sub {
  font-size: 12px;
  color: #64748b;
  margin-top: 3px;
}

.rank-metrics {
  display: flex;
  gap: 10px;
}

.metric-pill {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 10px;
  font-size: 12px;
}

.metric-uv {
  background: rgba(16, 185, 129, 0.14);
  border: 1px solid rgba(16, 185, 129, 0.28);
  color: #6ee7b7;
}

.metric-pv {
  background: rgba(99, 102, 241, 0.14);
  border: 1px solid rgba(99, 102, 241, 0.26);
  color: #a5b4fc;
}

.metric-num {
  font-size: 15px;
  font-weight: 700;
}

.metric-tag {
  font-size: 11px;
  opacity: 0.85;
}

.bar-track {
  width: 100%;
  height: 8px;
  border-radius: 999px;
  background: rgba(51, 65, 85, 0.55);
  overflow: hidden;
}

.bar-track-sm {
  height: 6px;
}

.bar-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #10b981, #6366f1);
  transition: width 0.35s ease;
}

.bar-fill-emerald {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #34d399, #059669);
}

.bar-fill-amber {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #fbbf24, #d97706);
}

.insights-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
  gap: 18px;
  margin-bottom: 20px;
}

.insights-grid .panel-card {
  margin-bottom: 0;
}

.simple-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.simple-bar-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.simple-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
  color: #e2e8f0;
}

.simple-left {
  min-width: 0;
}

.simple-name {
  font-weight: 600;
  color: #f8fafc;
}

.simple-sub {
  font-size: 11px;
  color: #64748b;
}

.simple-right {
  white-space: nowrap;
  font-size: 12px;
}

.device-name {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.spin {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
