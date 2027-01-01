<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  ArrowUpRight,
  Bot,
  BookOpen,
  Code2,
  Download,
  ExternalLink,
  Handshake,
  KeyRound,
  Mail,
  Puzzle,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Zap,
} from 'lucide-vue-next'
import SiteFooter from './SiteFooter.vue'
import { trackToolClick } from '../lib/tracker'

const USERSCRIPT_INSTALL_URL =
  'https://raw.githubusercontent.com/Archive-At-Home/archive-at-home.user.js/main/archive-at-home.user.js'
const USERSCRIPT_REPO_URL =
  'https://github.com/Archive-At-Home/archive-at-home.user.js'

interface ClientPartner {
  name: string
  repo: string
  url: string
  tagline: string
  desc: string
  platforms: string[]
  badge: string
  accent: 'indigo' | 'emerald'
}

interface PublicPartnerBot {
  bot_username: string
  display_name: string
  tier: 'partner' | 'verified'
  gp_multiplier: number
  quota_multiplier: number
  allow_preview_check: boolean
  note: string | null
}

const clients: ClientPartner[] = [
  {
    name: 'JHenTai',
    repo: 'jiangtian616/JHenTai',
    url: 'https://github.com/jiangtian616/JHenTai/',
    tagline: '全平台 Flutter E-Hentai / ExHentai 阅读与归档客户端',
    desc: '广受社区好评的跨平台第三方客户端，支持自定义配置 Archive-At-Home 服务地址与个人 API Key，一键调用分布式节点解析并下载高速归档。',
    platforms: ['Android', 'iOS', 'Windows', 'macOS', 'Linux'],
    badge: '原生适配',
    accent: 'indigo',
  },
  {
    name: 'NextE',
    repo: 'erosTeam/NextE',
    url: 'https://github.com/erosTeam/NextE',
    tagline: '原生适配 HarmonyOS NEXT 的 E-Hentai / ExHentai 客户端',
    desc: '专为 HarmonyOS NEXT 打造的原生 E-Hentai / ExHentai 第三方客户端，已完整适配 Archive-At-Home 开放归档解析协议，填入账号 API Key 即可开箱即用。',
    platforms: ['HarmonyOS NEXT', '原生应用', 'Archive-At-Home API'],
    badge: 'HarmonyOS NEXT 原生',
    accent: 'emerald',
  },
]

const officialBots = [
  {
    username: 'ArchiveAtHome_bot',
    name: 'Archive-At-Home 官方归档 Bot',
    role: '官方解析客户端',
    desc: '发送画廊链接即可快速解析高速 H@H 归档下载链接，支持原档与重采样切换、日语/英语标题切换以及一键跳转登录 Bot 授权绑定。',
    url: 'https://t.me/ArchiveAtHome_bot',
  },
  {
    username: 'ArchiveAtHome_Loginbot',
    name: 'Archive-At-Home 官方账号中心 Bot',
    role: '统一登录与授权',
    desc: '专用于官方账号注册、API Key 下发/重置、GP 余额查询、频道助推 VIP 核验，以及向官方与第三方认证 Bot 提供免粘贴一键授权回跳。',
    url: 'https://t.me/ArchiveAtHome_Loginbot',
  },
]

const partnerBots = ref<PublicPartnerBot[]>([])
const loadingBots = ref(true)

function formatBotPerks(bot: PublicPartnerBot): string[] {
  const perks: string[] = []
  if (bot.gp_multiplier === 0) perks.push('免扣个人 GP 配额')
  else if (bot.gp_multiplier < 1) perks.push(`GP ${bot.gp_multiplier}x 折扣`)
  if (bot.quota_multiplier > 1) perks.push(`${bot.quota_multiplier}x 配额上限`)
  if (bot.allow_preview_check) perks.push('支持 0 GP 缓存预检')
  return perks
}

onMounted(async () => {
  try {
    const res = await fetch('/api/public-partners', { cache: 'no-store' })
    if (res.ok) {
      const json = await res.json()
      partnerBots.value = Array.isArray(json?.bots) ? json.bots : []
    }
  } catch {
    // ignore
  } finally {
    loadingBots.value = false
  }
})
</script>

<template>
  <div class="partners-page">
    <div class="aah-container">
      <!-- Hero -->
      <header class="partners-hero">
        <span class="aah-badge aah-badge-indigo">
          <Handshake :size="13" />
          <span>Archive-At-Home 开放生态</span>
        </span>
        <h1 class="aah-page-title">合作伙伴与适配生态</h1>
        <p class="aah-page-desc">
          收录已原生适配 Archive-At-Home 归档解析协议的第三方 E-Hentai / ExHentai 客户端、官方 Bot 以及经认证的社区合作机器人。
        </p>
        <div class="hero-links">
          <a href="/account" class="aah-btn aah-btn-primary">
            <KeyRound :size="15" />
            <span>获取我的 API Key</span>
          </a>
          <a href="/docs/guide/bot-dev" class="aah-btn aah-btn-secondary">
            <Code2 :size="15" />
            <span>Bot 与客户端接入指南</span>
          </a>
          <a href="/docs/api/server" class="aah-btn aah-btn-secondary">
            <BookOpen :size="15" />
            <span>OpenAPI 接口文档</span>
          </a>
        </div>
      </header>

      <!-- Section 1: Third-party EH Clients -->
      <section class="eco-section">
        <div class="section-head">
          <div class="section-title">
            <Smartphone :size="18" class="text-indigo" />
            <h2>适配的 E-Hentai 第三方客户端</h2>
          </div>
          <span class="aah-badge">{{ clients.length }} 款已适配</span>
        </div>

        <div class="client-grid">
          <article
            v-for="item in clients"
            :key="item.name"
            class="aah-card aah-card-interactive partner-card"
            :class="`accent-${item.accent}`"
          >
            <div class="card-top">
              <div>
                <div class="name-row">
                  <h3>{{ item.name }}</h3>
                  <span
                    class="aah-badge"
                    :class="item.accent === 'indigo' ? 'aah-badge-indigo' : 'aah-badge-emerald'"
                  >
                    <ShieldCheck :size="12" />
                    <span>{{ item.badge }}</span>
                  </span>
                </div>
                <div class="repo-sub aah-mono">{{ item.repo }}</div>
              </div>
              <a
                :href="item.url"
                target="_blank"
                rel="noopener noreferrer"
                class="icon-ext"
                :title="`打开 ${item.name} GitHub 仓库`"
              >
                <ArrowUpRight :size="18" />
              </a>
            </div>

            <p class="card-tagline">{{ item.tagline }}</p>
            <p class="card-desc">{{ item.desc }}</p>

            <div class="tag-row">
              <span v-for="plat in item.platforms" :key="plat" class="plat-pill">
                {{ plat }}
              </span>
            </div>

            <div class="card-actions">
              <a
                :href="item.url"
                target="_blank"
                rel="noopener noreferrer"
                class="aah-btn aah-btn-primary btn-sm"
              >
                <span>访问 GitHub</span>
                <ExternalLink :size="13" />
              </a>
              <a href="/account" class="aah-btn aah-btn-secondary btn-sm">
                <KeyRound :size="13" />
                <span>复制 API Key</span>
              </a>
            </div>
          </article>
        </div>
      </section>

      <!-- Section 1.5: Official Browser Userscript -->
      <section class="eco-section">
        <div class="section-head">
          <div class="section-title">
            <Puzzle :size="18" class="text-amber" />
            <h2>官方浏览器脚本（油猴 / Tampermonkey）</h2>
          </div>
          <span class="aah-badge aah-badge-amber">网页直连 · 一键安装</span>
        </div>

        <article class="aah-card aah-card-interactive partner-card userscript-card">
          <div class="card-top">
            <div>
              <div class="name-row">
                <h3>A@H 下载助手</h3>
                <span class="aah-badge aah-badge-amber">
                  <ShieldCheck :size="12" />
                  <span>官方维护</span>
                </span>
              </div>
              <div class="repo-sub aah-mono">Archive-At-Home/archive-at-home.user.js</div>
            </div>
            <a
              :href="USERSCRIPT_REPO_URL"
              target="_blank"
              rel="noopener noreferrer"
              class="icon-ext"
              title="打开 A@H 下载助手 GitHub 仓库"
            >
              <ArrowUpRight :size="18" />
            </a>
          </div>

          <p class="card-tagline">在 E-Hentai / ExHentai 画廊页面直接一键解析并下载高速归档</p>
          <p class="card-desc">
            安装后在画廊详情页右上角自动呈现悬浮助手，支持官网账户同步、Telegram / Google / API Key 登录，并可免耗 GP 随时切换原档 / 重采样 1280x 与日语 / 英文压缩包标题。
          </p>

          <div class="tag-row">
            <span class="plat-pill">Chrome / Edge / Firefox / Safari</span>
            <span class="plat-pill">Tampermonkey</span>
            <span class="plat-pill">Violentmonkey</span>
            <span class="plat-pill">ScriptCat</span>
          </div>

          <div class="card-actions">
            <a
              :href="USERSCRIPT_INSTALL_URL"
              target="_blank"
              rel="noopener noreferrer"
              class="aah-btn aah-btn-primary btn-sm"
              @click="trackToolClick('userscript-install')"
            >
              <Download :size="14" />
              <span>一键安装到油猴</span>
            </a>
            <a
              :href="USERSCRIPT_REPO_URL"
              target="_blank"
              rel="noopener noreferrer"
              class="aah-btn aah-btn-secondary btn-sm"
            >
              <Code2 :size="13" />
              <span>GitHub 源码</span>
              <ExternalLink :size="12" />
            </a>
            <a href="/account" class="aah-btn aah-btn-secondary btn-sm">
              <KeyRound :size="13" />
              <span>官网账户同步</span>
            </a>
          </div>
        </article>
      </section>

      <!-- Section 2: Official & Verified Partner Bots -->
      <section class="eco-section">
        <div class="section-head">
          <div class="section-title">
            <Bot :size="18" class="text-emerald" />
            <h2>官方与认证合作 Telegram Bot</h2>
          </div>
          <span class="aah-badge aah-badge-emerald">
            官方 {{ officialBots.length }} · 合作认证 {{ partnerBots.length }}
          </span>
        </div>

        <div class="bot-grid">
          <!-- Official Bots -->
          <article v-for="ob in officialBots" :key="ob.username" class="aah-card partner-card bot-card">
            <div class="card-top">
              <div>
                <div class="name-row">
                  <h3>{{ ob.name }}</h3>
                  <span class="aah-badge aah-badge-sky">{{ ob.role }}</span>
                </div>
                <div class="repo-sub aah-mono">@{{ ob.username }}</div>
              </div>
              <a
                :href="ob.url"
                target="_blank"
                rel="noopener noreferrer"
                class="icon-ext"
                :title="`打开 @${ob.username}`"
              >
                <Send :size="16" />
              </a>
            </div>

            <p class="card-desc">{{ ob.desc }}</p>

            <div class="card-actions">
              <a
                :href="ob.url"
                target="_blank"
                rel="noopener noreferrer"
                class="aah-btn aah-btn-telegram btn-sm"
              >
                <Send :size="13" />
                <span>打开 @{{ ob.username }}</span>
              </a>
            </div>
          </article>

          <!-- Dynamic Verified Partner Bots from Shared D1 -->
          <article
            v-for="pb in partnerBots"
            :key="pb.bot_username"
            class="aah-card aah-card-interactive partner-card bot-card partner-highlight"
          >
            <div class="card-top">
              <div>
                <div class="name-row">
                  <h3>{{ pb.display_name }}</h3>
                  <span
                    class="aah-badge"
                    :class="pb.tier === 'partner' ? 'aah-badge-amber' : 'aah-badge-emerald'"
                  >
                    <Sparkles :size="11" />
                    <span>{{ pb.tier === 'partner' ? '核心合作节点 Bot' : '官方认证合作 Bot' }}</span>
                  </span>
                </div>
                <div class="repo-sub aah-mono">@{{ pb.bot_username }}</div>
              </div>
              <a
                :href="`https://t.me/${pb.bot_username}`"
                target="_blank"
                rel="noopener noreferrer"
                class="icon-ext"
              >
                <Send :size="16" />
              </a>
            </div>

            <p class="card-desc">
              {{ pb.note || '已通过 Archive-At-Home 官方认证的社区合作机器人，支持通过官方账号中心一键授权绑定。' }}
            </p>

            <div v-if="formatBotPerks(pb).length" class="tag-row">
              <span v-for="perk in formatBotPerks(pb)" :key="perk" class="perk-pill">
                <Zap :size="11" />
                <span>{{ perk }}</span>
              </span>
            </div>

            <div class="card-actions">
              <a
                :href="`https://t.me/${pb.bot_username}`"
                target="_blank"
                rel="noopener noreferrer"
                class="aah-btn aah-btn-telegram btn-sm"
              >
                <Send :size="13" />
                <span>前往 @{{ pb.bot_username }}</span>
              </a>
            </div>
          </article>

          <!-- Placeholder CTA if no partner bots registered yet -->
          <article v-if="!loadingBots && !partnerBots.length" class="aah-card partner-card invite-card">
            <div class="invite-top">
              <Sparkles :size="18" class="text-amber" />
              <h3>认证第三方合作 Bot 招募中</h3>
            </div>
            <p class="card-desc">
              如果你是节点贡献者或第三方 Bot 开发者，接入 <code>@ArchiveAtHome_Loginbot</code> 统一授权后即可申请官方认证，在后台审批生效后会实时展示在此页面。
            </p>
            <div class="card-actions">
              <a href="/docs/guide/bot-dev" class="aah-btn aah-btn-secondary btn-sm">
                <Code2 :size="13" />
                <span>阅读 Bot 开发指南</span>
              </a>
            </div>
          </article>
        </div>
      </section>

      <!-- Section 3: Join Ecosystem CTA -->
      <section class="aah-card join-card">
        <div class="join-main">
          <div class="join-title">
            <Handshake :size="20" class="text-indigo" />
            <h2>欢迎客户端、脚本与 Bot 开发者接入 Archive-At-Home</h2>
          </div>
          <p class="join-desc">
            已适配我们的开源客户端、浏览器脚本或第三方机器人，欢迎联系我们将你的项目收录至合作伙伴页面；节点贡献者开发的合作 Bot 还可申请 <strong>GP 折扣 / 免扣倍率、更高配额上限、0 GP 缓存预检与优先节点调度</strong> 等专属权益。
          </p>
        </div>
        <div class="join-actions">
          <a
            href="https://t.me/ArchiveAtHome"
            target="_blank"
            rel="noopener noreferrer"
            class="aah-btn aah-btn-telegram"
          >
            <Send :size="15" />
            <span>加入官方 Telegram 频道</span>
          </a>
          <a href="mailto:support@archive-at-home.org" class="aah-btn aah-btn-secondary">
            <Mail :size="15" />
            <span>support@archive-at-home.org</span>
          </a>
        </div>
      </section>
    </div>

    <SiteFooter />
  </div>
</template>

<style scoped>
.partners-page {
  min-height: calc(100vh - 64px);
  padding-top: 28px;
}

.partners-hero {
  margin-bottom: 36px;
}

.hero-links {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 20px;
}

.eco-section {
  margin-bottom: 34px;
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
  gap: 9px;
}

.section-title h2 {
  margin: 0;
  font-size: 19px;
  font-weight: 700;
  color: #f8fafc;
}

.client-grid,
.bot-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 18px;
}

.partner-card {
  display: flex;
  flex-direction: column;
  padding: 22px 24px;
}

.accent-indigo {
  border-color: rgba(99, 102, 241, 0.3);
}

.userscript-card {
  border-color: rgba(245, 158, 11, 0.32);
  background:
    radial-gradient(circle at 100% 0%, rgba(245, 158, 11, 0.08), transparent 55%),
    var(--aah-surface);
}

.accent-emerald {
  border-color: rgba(16, 185, 129, 0.3);
}

.partner-highlight {
  border-color: rgba(245, 158, 11, 0.35);
}

.invite-card {
  border-style: dashed;
  border-color: rgba(148, 163, 184, 0.28);
  background: rgba(15, 23, 42, 0.45);
}

.invite-top {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}

.invite-top h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #f8fafc;
}

.card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.name-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.name-row h3 {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: #f8fafc;
}

.repo-sub {
  margin-top: 4px;
  font-size: 12px;
  color: #64748b;
}

.icon-ext {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: rgba(148, 163, 184, 0.1);
  border: 1px solid rgba(148, 163, 184, 0.18);
  color: #cbd5e1;
  flex-shrink: 0;
  transition: all 0.16s ease;
}

.icon-ext:hover {
  background: rgba(99, 102, 241, 0.22);
  border-color: rgba(129, 140, 248, 0.45);
  color: #ffffff;
}

.card-tagline {
  margin: 0 0 8px;
  font-size: 14px;
  font-weight: 600;
  color: #e2e8f0;
}

.card-desc {
  margin: 0 0 16px;
  font-size: 13.5px;
  line-height: 1.65;
  color: #94a3b8;
  flex: 1;
}

.tag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-bottom: 16px;
}

.plat-pill {
  font-size: 11.5px;
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.2);
  color: #cbd5e1;
}

.perk-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 600;
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(245, 158, 11, 0.14);
  border: 1px solid rgba(245, 158, 11, 0.3);
  color: #fcd34d;
}

.card-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: auto;
}

.btn-sm {
  padding: 7px 13px;
  font-size: 12.5px;
}

.join-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 18px;
  padding: 24px 26px;
  margin-bottom: 24px;
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.12), rgba(16, 185, 129, 0.08));
  border-color: rgba(129, 140, 248, 0.32);
}

.join-main {
  max-width: 660px;
}

.join-title {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 8px;
}

.join-title h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  color: #f8fafc;
}

.join-desc {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.65;
  color: #cbd5e1;
}

.join-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.text-indigo { color: #818cf8; }
.text-emerald { color: #34d399; }
.text-amber { color: #fbbf24; }
</style>
