<script setup lang="ts">
import {
  AlertTriangle,
  BarChart3,
  Code2,
  Cookie,
  Download,
  ExternalLink,
  Link2,
  Puzzle,
  ShoppingCart,
  Smartphone,
  Store,
  Wrench,
} from 'lucide-vue-next'
import SiteFooter from './SiteFooter.vue'
import { trackToolClick } from '../lib/tracker'
import { useAuthStore } from '../lib/api'

interface ToolItem {
  id: string
  title: string
  badge: string
  badgeClass: string
  desc: string
  cta: string
  href: string
}

const { canViewMonitor } = useAuthStore()

const friendProjects: ToolItem[] = [
  {
    id: 'hv-pocket',
    title: 'HV Pocket 官方网站',
    badge: '站长项目 · 开源',
    badgeClass: 'aah-badge-sky',
    desc: 'HentaiVerse 非官方原生 Android 客户端（Kotlin + Jetpack Compose + Material 3），提供原生战斗操控、积木规则辅助、装备评分、市场设施与多世界管理。',
    cta: '访问 HV Pocket 官网',
    href: 'https://1235789gzy1.github.io/HV-Pocket/',
  },
]

const shopChannels: ToolItem[] = [
  {
    id: 'xmomo-shop',
    title: 'xMomo 商店',
    badge: '唯一推荐商店',
    badgeClass: 'aah-badge-indigo',
    desc: '本站唯一推荐的自动化商店渠道，支持 EHentai 里站账户以及 GP / Credits / Hath 等相关服务购买。网页商店重建中，目前通过 Telegram Bot 下单。',
    cta: '打开商店 Bot (@tomomoax_bot)',
    href: 'https://t.me/tomomoax_bot',
  },
]

const USERSCRIPT_INSTALL_URL =
  'https://raw.githubusercontent.com/Archive-At-Home/archive-at-home.user.js/main/archive-at-home.user.js'
const USERSCRIPT_REPO_URL =
  'https://github.com/Archive-At-Home/archive-at-home.user.js'

const utilityTools: ToolItem[] = [
  {
    id: 'cookie-main',
    title: '里站 Cookie 获取',
    badge: '主入口',
    badgeClass: 'aah-badge-emerald',
    desc: '通过多个地区节点获取 ExHentai 登录 Cookie，解决部分地区网络无法正常访问或导出的难题。安全透明，不保存任何用户凭据。',
    cta: '打开工具网页 (ex.xmomo.net)',
    href: 'https://ex.xmomo.net/',
  },
  {
    id: 'cookie-backup',
    title: '里站 Cookie 获取 (备用)',
    badge: '备用入口',
    badgeClass: '',
    desc: '另一个备用的 ExHentai 登录 Cookie 提取通道。主入口获取不到时可以尝试此备用入口。',
    cta: '打开工具网页 (备用入口)',
    href: 'https://exhentai-igneous-generator.pages.dev/',
  },
]

function track(tool: string) {
  trackToolClick(tool)
}
</script>

<template>
  <div>
    <div class="aah-container-narrow">
      <div class="tools-header">
        <div>
          <span class="aah-badge aah-badge-indigo">社区生态</span>
          <h1 class="aah-page-title">工具、商店与友情链接</h1>
          <p class="aah-page-desc">
            聚合站长关联项目、推荐商店以及实用归档辅助工具。
          </p>
        </div>
        <a v-if="canViewMonitor" href="/stats" class="aah-btn aah-btn-secondary">
          <BarChart3 :size="16" />
          <span>查看访客统计</span>
        </a>
      </div>

      <div class="aah-alert aah-alert-amber safety-banner">
        <AlertTriangle :size="18" class="shrink-icon" />
        <p>
          <strong>安全提示：</strong>
          第三方工具及账户交易属于外部链接，请注意保护个人隐私与财产安全。本站仅作资源索引，不对第三方服务做任何形式的担保。
        </p>
      </div>

      <section class="tools-section">
        <div class="section-label">
          <span class="label-icon label-sky">
            <Link2 :size="18" />
          </span>
          <h2>友情链接 / 关联项目</h2>
        </div>

        <div class="cards-grid">
          <article
            v-for="item in friendProjects"
            :key="item.id"
            class="aah-card aah-card-interactive tool-card tool-card-featured"
          >
            <div>
              <div class="card-top">
                <div class="card-icon icon-sky">
                  <Smartphone :size="22" />
                </div>
                <span class="aah-badge" :class="item.badgeClass">{{ item.badge }}</span>
              </div>
              <h3>{{ item.title }}</h3>
              <p>{{ item.desc }}</p>
            </div>
            <a
              :href="item.href"
              target="_blank"
              rel="noopener noreferrer"
              class="aah-btn aah-btn-secondary card-btn card-btn-sky"
              @click="track(item.id)"
            >
              <span>{{ item.cta }}</span>
              <ExternalLink :size="15" />
            </a>
          </article>
        </div>
      </section>

      <section class="tools-section">
        <div class="section-label">
          <span class="label-icon label-indigo">
            <Store :size="18" />
          </span>
          <h2>推荐商店</h2>
        </div>

        <div class="cards-grid">
          <article
            v-for="item in shopChannels"
            :key="item.id"
            class="aah-card aah-card-interactive tool-card"
          >
            <div>
              <div class="card-top">
                <div class="card-icon icon-indigo">
                  <ShoppingCart :size="22" />
                </div>
                <span class="aah-badge" :class="item.badgeClass">{{ item.badge }}</span>
              </div>
              <h3>{{ item.title }}</h3>
              <p>{{ item.desc }}</p>
            </div>
            <a
              :href="item.href"
              target="_blank"
              rel="noopener noreferrer"
              class="aah-btn aah-btn-secondary card-btn card-btn-indigo"
              @click="track(item.id)"
            >
              <span>{{ item.cta }}</span>
              <ExternalLink :size="15" />
            </a>
          </article>
        </div>
      </section>

      <section class="tools-section">
        <div class="section-label">
          <span class="label-icon label-emerald">
            <Wrench :size="18" />
          </span>
          <h2>实用工具</h2>
        </div>

        <!-- 官方浏览器油猴脚本（一键安装） -->
        <article class="aah-card aah-card-interactive tool-card userscript-banner">
          <div>
            <div class="card-top">
              <div class="card-icon icon-amber">
                <Puzzle :size="22" />
              </div>
              <div class="badge-group">
                <span class="aah-badge aah-badge-amber">官方油猴脚本</span>
                <span class="aah-badge">E-Hentai / ExHentai</span>
              </div>
            </div>
            <h3>A@H 下载助手（archive-at-home.user.js）</h3>
            <p>
              在 E-Hentai / ExHentai 画廊详情页直接悬浮解析并下载高速归档。支持官网账户一键同步、Telegram / Google / API Key 登录，以及原档与重采样 1280x、日语 / 英文标题无损切换。
            </p>
            <div class="userscript-hint">
              点击下方按钮将自动呼出
              <a href="https://www.tampermonkey.net/" target="_blank" rel="noopener noreferrer">Tampermonkey（篡改猴）</a>
              / Violentmonkey / ScriptCat 一键安装页。
            </div>
          </div>
          <div class="userscript-actions">
            <a
              :href="USERSCRIPT_INSTALL_URL"
              target="_blank"
              rel="noopener noreferrer"
              class="aah-btn aah-btn-primary"
              @click="track('userscript-install')"
            >
              <Download :size="15" />
              <span>一键安装到油猴</span>
            </a>
            <a
              :href="USERSCRIPT_REPO_URL"
              target="_blank"
              rel="noopener noreferrer"
              class="aah-btn aah-btn-secondary"
            >
              <Code2 :size="15" />
              <span>查看 GitHub 源码</span>
              <ExternalLink :size="13" />
            </a>
          </div>
        </article>

        <div class="cards-grid">
          <article
            v-for="item in utilityTools"
            :key="item.id"
            class="aah-card aah-card-interactive tool-card"
          >
            <div>
              <div class="card-top">
                <div class="card-icon icon-emerald">
                  <Cookie :size="22" />
                </div>
                <span class="aah-badge" :class="item.badgeClass">{{ item.badge }}</span>
              </div>
              <h3>{{ item.title }}</h3>
              <p>{{ item.desc }}</p>
            </div>
            <a
              :href="item.href"
              target="_blank"
              rel="noopener noreferrer"
              class="aah-btn aah-btn-secondary card-btn card-btn-emerald"
              @click="track(item.id)"
            >
              <span>{{ item.cta }}</span>
              <ExternalLink :size="15" />
            </a>
          </article>
        </div>
      </section>
    </div>

    <SiteFooter />
  </div>
</template>

<style scoped>
.tools-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 24px;
}

.safety-banner {
  margin-bottom: 36px;
}

.safety-banner p {
  margin: 0;
}

.shrink-icon {
  flex-shrink: 0;
  margin-top: 2px;
}

.tools-section {
  margin-bottom: 40px;
}

.section-label {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 12px;
  margin-bottom: 20px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.14);
}

.section-label h2 {
  font-size: 19px;
  font-weight: 700;
  color: #f8fafc;
  margin: 0;
}

.label-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 10px;
}

.label-sky {
  background: rgba(56, 189, 248, 0.14);
  color: #38bdf8;
}

.label-emerald {
  background: rgba(16, 185, 129, 0.14);
  color: #34d399;
}

.label-indigo {
  background: rgba(99, 102, 241, 0.14);
  color: #818cf8;
}

.cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
  gap: 18px;
}

.tool-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 24px;
}

.tool-card-featured {
  border-color: rgba(56, 189, 248, 0.28);
  background:
    radial-gradient(circle at 100% 0%, rgba(56, 189, 248, 0.08), transparent 55%),
    var(--aah-surface);
}

.card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

.card-icon {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.icon-sky {
  background: rgba(56, 189, 248, 0.14);
  color: #38bdf8;
  border: 1px solid rgba(56, 189, 248, 0.28);
}

.icon-emerald {
  background: rgba(16, 185, 129, 0.14);
  color: #34d399;
  border: 1px solid rgba(16, 185, 129, 0.28);
}

.icon-indigo {
  background: rgba(99, 102, 241, 0.14);
  color: #818cf8;
  border: 1px solid rgba(99, 102, 241, 0.28);
}

.icon-amber {
  background: rgba(245, 158, 11, 0.14);
  color: #fbbf24;
  border: 1px solid rgba(245, 158, 11, 0.3);
}

.userscript-banner {
  margin-bottom: 18px;
  border-color: rgba(245, 158, 11, 0.28);
  background:
    radial-gradient(circle at 100% 0%, rgba(245, 158, 11, 0.09), transparent 55%),
    var(--aah-surface);
}

.badge-group {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.userscript-hint {
  font-size: 12.5px;
  color: #94a3b8;
  margin: -10px 0 18px;
  line-height: 1.5;
}

.userscript-hint a {
  color: #fbbf24;
  text-decoration: underline;
}

.userscript-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.tool-card h3 {
  font-size: 17px;
  font-weight: 700;
  color: #f8fafc;
  margin: 0 0 8px;
}

.tool-card p {
  font-size: 14px;
  line-height: 1.65;
  color: #94a3b8;
  margin: 0 0 22px;
}

.card-btn {
  width: 100%;
}

.card-btn-sky:hover {
  background: #0284c7 !important;
  border-color: #0284c7 !important;
  color: #ffffff !important;
}

.card-btn-emerald:hover {
  background: #059669 !important;
  border-color: #059669 !important;
  color: #ffffff !important;
}

.card-btn-indigo:hover {
  background: #4f46e5 !important;
  border-color: #4f46e5 !important;
  color: #ffffff !important;
}
</style>
