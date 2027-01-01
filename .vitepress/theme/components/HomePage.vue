<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  Activity,
  Archive,
  ArrowRight,
  BookOpen,
  Code2,
  Cpu,
  Database,
  Gauge,
  Send,
  ShieldCheck,
  Terminal,
  UserCheck,
  Wrench,
} from 'lucide-vue-next'
import SiteFooter from './SiteFooter.vue'
import { type PublicStatsResponse, useAuthStore } from '../lib/api'

const { isLoggedIn, getPublicStats, openLoginModal } = useAuthStore()

const publicStats = ref<PublicStatsResponse | null>(null)

const successRate24h = computed(() => {
  const p = publicStats.value?.parse
  if (!p || !p.tasks_24h) return '—'
  return `${((p.success_24h / p.tasks_24h) * 100).toFixed(1)}%`
})

function fmtNum(v?: number | null) {
  if (v === null || v === undefined) return '—'
  return Number(v).toLocaleString('en-US')
}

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

onMounted(async () => {
  try {
    publicStats.value = await getPublicStats()
  } catch {
    // ignore
  }
})

const features = [
  {
    icon: Cpu,
    title: '分布式志愿节点',
    desc: '中控服务器根据节点实时负载、免费配额与 GP 意愿智能调度，共享闲置配额给更多用户。',
    accent: 'indigo',
  },
  {
    icon: Database,
    title: '私有化 7 天缓存',
    desc: '每位用户享有独立缓存与自动请求合并，重复画廊秒级命中且不额外消耗 GP。',
    accent: 'emerald',
  },
  {
    icon: Gauge,
    title: 'GP 透明与令牌桶限流',
    desc: '基于 Redis 令牌桶分级限流，每次解析返回精确 GP 成本，开销清晰可控。',
    accent: 'sky',
  },
  {
    icon: ShieldCheck,
    title: '开放 API 与安全认证',
    desc: '支持 Telegram 一键登录与 Bearer API Key 认证，轻松接入 Bot、油猴脚本与客户端。',
    accent: 'amber',
  },
]

const paths = [
  {
    icon: UserCheck,
    tag: '普通用户',
    title: '登录即用，在线解析',
    desc: '使用 Telegram 或 Google 一键登录获取专属 API Key，在网页账户中心直接粘贴画廊链接即可获取高速归档下载。',
    cta: '进入账户中心',
    link: '/account',
  },
  {
    icon: Code2,
    tag: '开发者',
    title: '标准化 REST API',
    desc: '完整的 OpenAPI 3.1 交互式文档，支持自定义 X-Client 标识，几行代码即可集成到机器人或应用。',
    cta: '查看 API 文档',
    link: '/docs/api/server',
  },
  {
    icon: Terminal,
    tag: '节点贡献者',
    title: '共享配额，助力公益',
    desc: '通过 Docker 或单二进制文件快速部署工作节点，内置本地 Web Dashboard 实时监控任务与 GP 消耗。',
    cta: '阅读节点部署指南',
    link: '/docs/guide/node',
  },
]
</script>

<template>
  <div class="home-wrap">
    <section class="hero">
      <div class="hero-glow" aria-hidden="true"></div>
      <div class="hero-inner">
        <div class="aah-badge aah-badge-indigo hero-pill">
          <span class="pulse-dot"></span>
          <span>E-Hentai / ExHentai 开源公益分布式归档平台</span>
        </div>

        <h1 class="hero-title">Archive-At-Home</h1>
        <p class="hero-subtitle">让归档更简单</p>
        <p class="hero-desc">
          共享您无处使用的归档配额，通过分布式志愿节点网络，将其免费提供给更多想要体验极速和完整归档下载的海量用户。
        </p>

        <div class="hero-actions">
          <a v-if="isLoggedIn" href="/account" class="aah-btn aah-btn-primary hero-btn-lg">
            <Archive :size="18" />
            <span>进入账户中心</span>
            <ArrowRight :size="16" />
          </a>
          <button v-else type="button" class="aah-btn aah-btn-primary hero-btn-lg" @click="openLoginModal">
            <Archive :size="18" />
            <span>登录 / 注册账户</span>
            <ArrowRight :size="16" />
          </button>
          <a href="/docs/guide/overview" class="aah-btn aah-btn-secondary hero-btn-lg">
            <BookOpen :size="18" />
            <span>平台文档</span>
          </a>
          <a href="/tools" class="aah-btn aah-btn-secondary hero-btn-lg">
            <Wrench :size="18" />
            <span>小工具 / 商店</span>
          </a>
          <a
            href="https://t.me/ArchiveAtHome"
            target="_blank"
            rel="noopener noreferrer"
            class="aah-btn aah-btn-telegram hero-btn-lg"
          >
            <Send :size="17" />
            <span>Telegram 频道</span>
          </a>
        </div>

        <!-- 全站公开运行数据公示条 -->
        <a href="/stats" class="aah-card live-strip" title="点击查看实时全站运行状态">
          <div class="live-strip-head">
            <span class="live-indicator">
              <span class="pulse-dot"></span>
              <span>实时运行公示</span>
            </span>
            <span class="live-more">
              <Activity :size="14" />
              <span>完整状态面板</span>
              <ArrowRight :size="13" />
            </span>
          </div>
          <div class="live-metrics">
            <div class="live-metric">
              <span class="live-label">24 小时解析量</span>
              <strong
                class="live-val text-indigo aah-mono"
                :title="publicStats?.parse ? `精确值：${fmtNum(publicStats.parse.tasks_24h)}` : ''"
              >
                {{ publicStats?.parse ? fmtCompactNum(publicStats.parse.tasks_24h) : '待接入' }}
              </strong>
            </div>
            <div class="live-metric">
              <span class="live-label">24h 成功率</span>
              <strong class="live-val text-emerald aah-mono">
                {{ publicStats?.parse ? successRate24h : '—' }}
              </strong>
            </div>
            <div class="live-metric">
              <span class="live-label">在线工作节点</span>
              <strong class="live-val text-sky aah-mono">
                {{ publicStats ? fmtNum(publicStats.pool.online_nodes) : '—' }}
              </strong>
            </div>
            <div class="live-metric">
              <span class="live-label">节点池可用 GP</span>
              <strong
                class="live-val text-amber aah-mono"
                :title="publicStats ? `精确值：${fmtNum(publicStats.pool.total_gp_balance)} GP` : ''"
              >
                {{ publicStats ? fmtCompactNum(publicStats.pool.total_gp_balance) : '—' }}
              </strong>
            </div>
          </div>
        </a>
      </div>
    </section>

    <section class="section-block">
      <div class="section-head">
        <span class="aah-badge aah-badge-emerald">核心特性</span>
        <h2>为稳定、透明、低门槛归档而设计</h2>
        <p>整合官网、文档中心、交互式 API 与个人账户中心，一站式完成从接入到日常使用。</p>
      </div>

      <div class="feature-grid">
        <article
          v-for="item in features"
          :key="item.title"
          class="aah-card aah-card-interactive feature-card"
        >
          <div class="feature-icon" :class="`icon-${item.accent}`">
            <component :is="item.icon" :size="22" />
          </div>
          <h3>{{ item.title }}</h3>
          <p>{{ item.desc }}</p>
        </article>
      </div>
    </section>

    <section class="section-block">
      <div class="section-head">
        <span class="aah-badge aah-badge-indigo">快速开始</span>
        <h2>选择适合你的参与方式</h2>
      </div>

      <div class="path-grid">
        <a
          v-for="item in paths"
          :key="item.title"
          :href="item.link"
          class="aah-card aah-card-interactive path-card"
        >
          <div class="path-top">
            <span class="aah-badge">{{ item.tag }}</span>
            <component :is="item.icon" :size="20" class="path-icon" />
          </div>
          <h3>{{ item.title }}</h3>
          <p>{{ item.desc }}</p>
          <div class="path-cta">
            <span>{{ item.cta }}</span>
            <ArrowRight :size="15" />
          </div>
        </a>
      </div>
    </section>

    <SiteFooter />
  </div>
</template>

<style scoped>
.home-wrap {
  position: relative;
  overflow-x: clip;
}

.hero {
  position: relative;
  padding: 88px 24px 64px;
  text-align: center;
}

.hero-glow {
  position: absolute;
  top: -120px;
  left: 50%;
  transform: translateX(-50%);
  width: min(920px, 100vw);
  height: 460px;
  background:
    radial-gradient(circle at 35% 40%, rgba(99, 102, 241, 0.28), transparent 55%),
    radial-gradient(circle at 68% 45%, rgba(16, 185, 129, 0.16), transparent 52%);
  filter: blur(48px);
  pointer-events: none;
  z-index: 0;
}

.hero-inner {
  position: relative;
  z-index: 1;
  max-width: 820px;
  margin: 0 auto;
}

.hero-pill {
  margin-bottom: 22px;
}

.pulse-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #34d399;
  box-shadow: 0 0 12px rgba(52, 211, 153, 0.8);
}

.hero-title {
  font-size: clamp(40px, 7vw, 64px);
  font-weight: 800;
  letter-spacing: -0.04em;
  line-height: 1.08;
  margin: 0 0 14px;
  background: linear-gradient(180deg, #ffffff 10%, #cbd5e1 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.hero-subtitle {
  font-size: clamp(20px, 3vw, 26px);
  font-weight: 600;
  color: #818cf8;
  margin: 0 0 18px;
}

.hero-desc {
  font-size: 16px;
  line-height: 1.75;
  color: #94a3b8;
  max-width: 620px;
  margin: 0 auto 34px;
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
}

.hero-btn-lg {
  padding: 13px 22px;
  border-radius: 14px;
  font-size: 15px;
}

.section-block {
  max-width: 1120px;
  margin: 0 auto;
  padding: 40px 24px 36px;
}

.section-head {
  text-align: center;
  max-width: 640px;
  margin: 0 auto 36px;
}

.section-head h2 {
  font-size: clamp(24px, 3.6vw, 32px);
  font-weight: 800;
  letter-spacing: -0.025em;
  color: #f8fafc;
  margin: 14px 0 10px;
}

.section-head p {
  font-size: 15px;
  color: #94a3b8;
  line-height: 1.7;
  margin: 0;
}

.feature-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 18px;
}

.feature-card {
  padding: 26px;
}

.feature-icon {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 18px;
}

.icon-indigo {
  background: rgba(99, 102, 241, 0.14);
  color: #818cf8;
  border: 1px solid rgba(99, 102, 241, 0.28);
}

.icon-emerald {
  background: rgba(16, 185, 129, 0.14);
  color: #34d399;
  border: 1px solid rgba(16, 185, 129, 0.28);
}

.icon-sky {
  background: rgba(56, 189, 248, 0.14);
  color: #38bdf8;
  border: 1px solid rgba(56, 189, 248, 0.28);
}

.icon-amber {
  background: rgba(245, 158, 11, 0.14);
  color: #fbbf24;
  border: 1px solid rgba(245, 158, 11, 0.28);
}

.feature-card h3 {
  font-size: 17px;
  font-weight: 700;
  color: #f8fafc;
  margin: 0 0 8px;
}

.feature-card p {
  font-size: 14px;
  line-height: 1.65;
  color: #94a3b8;
  margin: 0;
}

.path-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 18px;
}

.path-card {
  display: flex;
  flex-direction: column;
  padding: 26px;
  text-decoration: none !important;
}

.path-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18px;
}

.path-icon {
  color: #818cf8;
}

.path-card h3 {
  font-size: 18px;
  font-weight: 700;
  color: #f8fafc;
  margin: 0 0 8px;
}

.path-card p {
  font-size: 14px;
  line-height: 1.65;
  color: #94a3b8;
  margin: 0 0 22px;
  flex: 1;
}

.path-cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
  color: #818cf8;
}

.path-card:hover .path-cta {
  color: #a5b4fc;
}

.live-strip {
  display: block;
  max-width: 820px;
  margin: 34px auto 0;
  padding: 16px 20px;
  text-align: left;
  text-decoration: none !important;
  background: rgba(15, 23, 42, 0.72);
  border: 1px solid rgba(99, 102, 241, 0.28);
  transition: border-color 0.18s ease, transform 0.18s ease;
}

.live-strip:hover {
  border-color: rgba(129, 140, 248, 0.58);
  transform: translateY(-2px);
}

.live-strip-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
  font-size: 12px;
}

.live-indicator {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: #6ee7b7;
  font-weight: 600;
}

.live-more {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #a5b4fc;
  font-weight: 600;
}

.live-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.live-metric {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.live-label {
  font-size: 12px;
  color: #94a3b8;
}

.live-val {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.2;
}

.text-indigo { color: #a5b4fc; }
.text-emerald { color: #34d399; }
.text-sky { color: #38bdf8; }
.text-amber { color: #fbbf24; }

@media (max-width: 720px) {
  .live-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
