<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  RefreshCw,
  Rocket,
  RotateCcw,
  Send,
  Settings2,
  Sparkles,
  User,
} from 'lucide-vue-next'
import MyNodesPanel from './MyNodesPanel.vue'
import SiteFooter from './SiteFooter.vue'
import TelegramLoginWidget from './TelegramLoginWidget.vue'
import {
  DEFAULT_API_BASE,
  buildArchiveVariantUrl,
  isHathArchiveUrl,
  type ParseResult,
  useAuthStore,
} from '../lib/api'
import { openExternalDownload } from '../lib/telegram-miniapp'

const {
  state,
  isLoggedIn,
  canViewMonitor,
  initAuthFromStorage,
  setApiBase,
  logoutUser,
  refreshProfile,
  refreshBalance,
  refreshBoostStatus,
  resetUserApiKey,
  getGoogleLoginUrl,
  openAuthPopup,
  startBindTelegram,
  startBindGoogle,
  consumeOAuthCallback,
  parseGallery,
  extractGalleryInput,
} = useAuthStore()

// Auth form state
const authTab = ref<'oauth' | 'apikey'>('oauth')
const manualApiKey = ref('')
const authError = ref('')
const authSuccess = ref('')
const submitting = ref(false)

// Server config toggle
const showServerConfig = ref(false)
const serverInput = ref(DEFAULT_API_BASE)

// Dashboard state
const showApiKey = ref(false)
const copiedKey = ref(false)
const refreshingBalance = ref(false)
const refreshingBoost = ref(false)
const bindingTg = ref(false)
const bindingGoogle = ref(false)
const confirmReset = ref(false)
const resettingKey = ref(false)
const dashboardNotice = ref('')
const dashboardError = ref('')

// Online parser state & persisted download preferences
const PREFS_STORAGE_KEY = 'aah_download_prefs'
const quickUrl = ref('')
const galleryId = ref('')
const galleryKey = ref('')
const forceParse = ref(false)
const downloadResampled = ref(false)
const downloadJpTitle = ref(true)
const parsing = ref(false)
const parseError = ref('')
const parseResult = ref<(ParseResult & { gid: string; token: string; at: string }) | null>(null)
const parseHistory = ref<Array<ParseResult & { gid: string; token: string; at: string }>>([])

function loadDownloadPrefs() {
  if (typeof window === 'undefined') return
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw)
    if (typeof parsed.resampled === 'boolean') downloadResampled.value = parsed.resampled
    if (typeof parsed.jpTitle === 'boolean') downloadJpTitle.value = parsed.jpTitle
  } catch {
    // ignore malformed prefs
  }
}

function saveDownloadPrefs(next: { resampled?: boolean; jpTitle?: boolean }) {
  if (typeof next.resampled === 'boolean') downloadResampled.value = next.resampled
  if (typeof next.jpTitle === 'boolean') downloadJpTitle.value = next.jpTitle
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({
        resampled: downloadResampled.value,
        jpTitle: downloadJpTitle.value,
      })
    )
  } catch {
    // ignore storage errors
  }
}

const effectiveArchiveUrl = computed(() => {
  const raw = parseResult.value?.archive_url
  if (!raw) return ''
  return buildArchiveVariantUrl(raw, {
    resampled: downloadResampled.value,
    jpTitle: downloadJpTitle.value,
    directDownload: true,
  })
})

const currentVariantLabel = computed(() => {
  const quality = downloadResampled.value ? '重采样 1280x' : '原档'
  const lang = downloadJpTitle.value ? '日语标题' : '英文标题'
  const flag = (downloadResampled.value ? 1 : 0) + (downloadJpTitle.value ? 2 : 0)
  return `${quality} · ${lang} (/${flag})`
})

const effectiveTierLevel = computed(() =>
  state.effectiveLevel !== null ? state.effectiveLevel : (state.user?.level ?? 0)
)

const tierBadge = computed(() => {
  const lvl = effectiveTierLevel.value
  if (lvl >= 1) {
    const mult = Math.min(lvl + 1, 5)
    const cap = (604800 * mult).toLocaleString('en-US')
    return {
      text: state.boosted
        ? `助推 VIP (Lv.${lvl} · ${mult}x)`
        : `VIP 高级档 (Lv.${lvl} · ${mult}x)`,
      cls: 'aah-badge-amber',
      quotaDesc: `${mult}x 恢复速率 · ${cap} 容量上限`,
    }
  }
  if (lvl < 0) {
    return {
      text: 'Google 基础档 (Lv.-1)',
      cls: 'aah-badge-sky',
      quotaDesc: '1 天容量上限 (86,400) · 绑定 Telegram 即可升级 7 倍容量',
    }
  }
  return {
    text: '标准档 (Lv.0)',
    cls: 'aah-badge-indigo',
    quotaDesc: '7 天容量上限 (604,800) · 助推频道可递增至最高 5x VIP',
  }
})

const boostChannelSlug = computed(() => {
  const raw = (state.boostChannel || 'ArchiveAtHome').trim()
  return raw.replace(/^@/, '')
})

const boostChannelUrl = computed(() => `https://t.me/boost/${boostChannelSlug.value}`)

function handleDownloadLink(ev: MouseEvent, url?: string) {
  if (!url) return
  if (openExternalDownload(url)) {
    ev.preventDefault()
  }
}

function formatHistoryDownloadUrl(rawUrl?: string) {
  if (!rawUrl) return ''
  return buildArchiveVariantUrl(rawUrl, {
    resampled: downloadResampled.value,
    jpTitle: downloadJpTitle.value,
    directDownload: true,
  })
}

const maskedApiKey = computed(() => {
  const key = state.apiKey
  if (!key) return ''
  if (key.length <= 10) return '••••••••••'
  return `${key.slice(0, 6)}••••••••••••${key.slice(-4)}`
})

const statusBadge = computed(() => {
  const s = state.user?.status
  if (s === 'active') return { text: '正常 (active)', cls: 'aah-badge-emerald' }
  if (s === 'suspended') return { text: '已暂停 (suspended)', cls: 'aah-badge-amber' }
  if (s === 'banned') return { text: '已封禁 (banned)', cls: 'aah-badge-rose' }
  return { text: s || '未知', cls: '' }
})

function formatDate(iso?: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('zh-CN')
}

function handleGoogleLogin() {
  authError.value = ''
  const baseUrl = new URL(getGoogleLoginUrl('/account.html'))
  const redirectParam = baseUrl.searchParams.get('redirect_url')
  if (redirectParam) {
    const rUrl = new URL(redirectParam)
    rUrl.searchParams.set('popup', '1')
    baseUrl.searchParams.set('redirect_url', rUrl.toString())
  }
  openAuthPopup(baseUrl.toString(), {
    onError: (msg) => {
      authError.value = msg
    },
  })
}

async function handleApiKeyLogin() {
  authError.value = ''
  authSuccess.value = ''
  if (!manualApiKey.value.trim()) {
    authError.value = '请输入 API Key（例如 sk-xxxxxxxx）'
    return
  }
  submitting.value = true
  try {
    await refreshProfile(manualApiKey.value.trim())
    manualApiKey.value = ''
  } catch (err: any) {
    authError.value = err?.message || 'API Key 验证失败'
  } finally {
    submitting.value = false
  }
}

function applyServerBase() {
  setApiBase(serverInput.value)
  serverInput.value = state.apiBase
  authSuccess.value = `API 地址已更新为 ${state.apiBase}`
}

async function handleBindTelegram() {
  bindingTg.value = true
  dashboardError.value = ''
  try {
    const url = await startBindTelegram('/account.html')
    window.location.href = url
  } catch (err: any) {
    dashboardError.value = err?.message || '发起 Telegram 绑定失败（请确认后端已更新）'
    bindingTg.value = false
  }
}

async function handleBindGoogle() {
  bindingGoogle.value = true
  dashboardError.value = ''
  try {
    const url = await startBindGoogle('/account.html')
    window.location.href = url
  } catch (err: any) {
    dashboardError.value = err?.message || '发起 Google 绑定失败（请确认后端已配置 Google OAuth）'
    bindingGoogle.value = false
  }
}

async function handleRefreshBoost() {
  refreshingBoost.value = true
  dashboardError.value = ''
  try {
    const profile = await refreshBoostStatus()
    const mult = Math.min((profile.effective_level ?? 1) + 1, 5)
    dashboardNotice.value = profile.boosted
      ? `🎉 检测到你正在助推官方频道（${profile.boost_count || 1} 次），当前已激活 ${mult}x VIP 配额！`
      : '已刷新助推状态：暂未检测到有效频道助推（助推后请等待几秒再次点击刷新）'
  } catch (err: any) {
    dashboardError.value = err?.message || '刷新助推状态失败（请确认后端已配置频道助推功能）'
  } finally {
    refreshingBoost.value = false
  }
}

async function copyApiKey() {
  if (!state.apiKey) return
  try {
    await navigator.clipboard.writeText(state.apiKey)
    copiedKey.value = true
    window.setTimeout(() => {
      copiedKey.value = false
    }, 2000)
  } catch {
    dashboardError.value = '复制失败，请手动展开并复制'
  }
}

async function handleRefreshBalance() {
  refreshingBalance.value = true
  dashboardError.value = ''
  try {
    await refreshBalance()
    dashboardNotice.value = 'GP 余额已刷新'
    window.setTimeout(() => (dashboardNotice.value = ''), 2500)
  } catch (err: any) {
    dashboardError.value = err?.message || '刷新余额失败'
  } finally {
    refreshingBalance.value = false
  }
}

async function handleResetKey() {
  resettingKey.value = true
  dashboardError.value = ''
  try {
    await resetUserApiKey()
    confirmReset.value = false
    showApiKey.value = true
    dashboardNotice.value = 'API Key 已重置，旧 Key 已立即失效'
  } catch (err: any) {
    dashboardError.value = err?.message || '重置 API Key 失败'
  } finally {
    resettingKey.value = false
  }
}

function onQuickUrlInput() {
  const parsed = extractGalleryInput(quickUrl.value)
  if (parsed) {
    galleryId.value = parsed.gid
    galleryKey.value = parsed.token
  }
}

async function handleParse() {
  parseError.value = ''
  if (quickUrl.value.trim() && (!galleryId.value.trim() || !galleryKey.value.trim())) {
    onQuickUrlInput()
  }
  if (!galleryId.value.trim() || !galleryKey.value.trim()) {
    parseError.value = '请粘贴有效的画廊链接，或填写 Gallery ID 与 Gallery Key'
    return
  }

  parsing.value = true
  try {
    const res = await parseGallery(galleryId.value, galleryKey.value, forceParse.value)
    if (res.error) {
      parseError.value = res.error
      return
    }
    const item = {
      ...res,
      gid: galleryId.value.trim(),
      token: galleryKey.value.trim(),
      at: new Date().toLocaleTimeString('zh-CN'),
    }
    parseResult.value = item
    parseHistory.value = [item, ...parseHistory.value.slice(0, 9)]
  } catch (err: any) {
    parseError.value = err?.message || '解析请求失败'
  } finally {
    parsing.value = false
  }
}

async function copyText(text?: string) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    dashboardNotice.value = '下载链接已复制'
    window.setTimeout(() => (dashboardNotice.value = ''), 2000)
  } catch {
    // ignore
  }
}

onMounted(async () => {
  initAuthFromStorage()
  loadDownloadPrefs()
  serverInput.value = state.apiBase
  try {
    const cb = await consumeOAuthCallback()
    if (cb.error) {
      if (isLoggedIn.value) {
        dashboardError.value = cb.error
      } else {
        authError.value = cb.error
      }
    } else if (cb.loggedIn) {
      dashboardNotice.value = '登录成功'
    } else if (cb.bound === 'telegram') {
      dashboardNotice.value = '🎉 Telegram 绑定成功！已自动升级为标准 7 天全额配额。'
    } else if (cb.bound === 'google') {
      dashboardNotice.value = '✅ Google 账号绑定 / 改绑成功！'
    }
  } catch (err: any) {
    authError.value = err?.message || '登录回调验证失败，请重试'
  }
})
</script>

<template>
  <div>
    <div class="aah-container-narrow">
      <!-- 未登录：Telegram + Google 认证入口 -->
      <template v-if="!isLoggedIn">
        <div class="auth-hero">
          <span class="aah-badge aah-badge-indigo">账户系统</span>
          <h1 class="aah-page-title">登录 Archive-At-Home</h1>
          <p class="aah-page-desc">
            支持 Telegram（推荐）与 Google 账号一键登录，获取专属 API Key 并使用在线归档解析器。
          </p>
        </div>

        <div class="aah-card auth-card">
          <div class="auth-tabs" role="tablist">
            <button
              type="button"
              class="auth-tab"
              :class="{ active: authTab === 'oauth' }"
              @click="authTab = 'oauth'; authError = ''"
            >
              <Send :size="15" />
              <span>Telegram / Google 登录</span>
            </button>
            <button
              type="button"
              class="auth-tab"
              :class="{ active: authTab === 'apikey' }"
              @click="authTab = 'apikey'; authError = ''"
            >
              <KeyRound :size="15" />
              <span>API Key 登录</span>
            </button>
          </div>

          <div v-if="authError" class="aah-alert aah-alert-rose msg-box">
            <AlertCircle :size="17" class="shrink-icon" />
            <span>{{ authError }}</span>
          </div>
          <div v-if="authSuccess" class="aah-alert aah-alert-emerald msg-box">
            <CheckCircle2 :size="17" class="shrink-icon" />
            <span>{{ authSuccess }}</span>
          </div>

          <!-- Tab 1: Telegram 内嵌登录 + Google 弹窗登录 -->
          <div v-if="authTab === 'oauth'" class="tab-panel">
            <div class="oauth-buttons">
              <TelegramLoginWidget
                @error="(msg) => { authError = msg }"
              />

              <button
                type="button"
                class="aah-btn aah-btn-secondary oauth-btn google-btn"
                @click="handleGoogleLogin"
              >
                <svg class="google-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                </svg>
                <span class="oauth-btn-text">
                  <strong>使用 Google 账号登录</strong>
                  <small>基础 1 天配额 · 登录后绑定 Telegram 可立即升满额</small>
                </span>
              </button>
            </div>

            <div class="tier-preview">
              <div class="tier-preview-title">
                <Sparkles :size="14" class="text-amber" />
                <span>配额档位说明</span>
              </div>
              <ul>
                <li><strong>Google 基础档</strong>：容量上限 1 天（86,400 GP），无需 Telegram 即可快速体验</li>
                <li><strong>Telegram 标准档</strong>：容量上限 7 天（604,800 GP），TG 登录或绑定 TG 即可享有</li>
                <li><strong>频道助推 VIP 档</strong>：5 倍恢复速率 + 3,024,000 容量，助推官方 TG 频道自动解锁</li>
              </ul>
            </div>
          </div>

          <!-- Tab 2: API Key -->
          <form v-else class="tab-panel" @submit.prevent="handleApiKeyLogin">
            <p class="panel-desc">
              如果您已通过 Telegram Bot 或其他方式获得 API Key（以 <code>sk-</code> 开头），可直接粘贴以登录账户中心。
            </p>
            <div class="form-field">
              <label>API Key</label>
              <input
                v-model="manualApiKey"
                type="password"
                class="aah-input aah-mono"
                placeholder="sk-xxxxxxxxxxxxxxxxxxxx"
                required
              />
            </div>
            <button type="submit" class="aah-btn aah-btn-primary submit-btn" :disabled="submitting">
              <Loader2 v-if="submitting" :size="16" class="spin" />
              <span>验证并登录</span>
            </button>
          </form>

          <!-- Server Endpoint Config -->
          <div class="server-footer">
            <button
              type="button"
              class="server-toggle"
              @click="showServerConfig = !showServerConfig"
            >
              <Settings2 :size="14" />
              <span>API 服务器：{{ state.apiBase }}</span>
            </button>

            <div v-if="showServerConfig" class="server-editor">
              <input
                v-model="serverInput"
                type="url"
                class="aah-input aah-mono"
                placeholder="https://api.archive-at-home.org"
              />
              <button type="button" class="aah-btn aah-btn-secondary" @click="applyServerBase">
                保存
              </button>
            </div>
          </div>
        </div>
      </template>

      <!-- 已登录：账户控制台 + 绑定/助推权益 + 在线归档解析 -->
      <template v-else>
        <div class="dash-header">
          <div>
            <div class="dash-badges">
              <span class="aah-badge" :class="statusBadge.cls">{{ statusBadge.text }}</span>
              <span class="aah-badge" :class="tierBadge.cls">
                <Crown v-if="effectiveTierLevel >= 1" :size="12" />
                <span>{{ tierBadge.text }}</span>
              </span>
              <span v-if="state.user?.telegram_id" class="aah-badge aah-badge-sky">Telegram 已绑定</span>
              <span v-if="state.user?.google_id" class="aah-badge">Google 已绑定</span>
            </div>
            <h1 class="aah-page-title">
              {{ state.user?.nickname || 'Archive-At-Home 用户' }}
            </h1>
            <p class="dash-meta aah-mono">
              ID: {{ state.user?.id }}
              <template v-if="state.user?.telegram_id"> · TG: {{ state.user.telegram_id }}</template>
              <template v-if="state.user?.email"> · {{ state.user.email }}</template>
            </p>
          </div>

          <div class="dash-actions">
            <button type="button" class="aah-btn aah-btn-danger" @click="logoutUser">
              <LogOut :size="15" />
              <span>退出登录</span>
            </button>
          </div>
        </div>

        <div v-if="dashboardNotice" class="aah-alert aah-alert-emerald msg-box">
          <CheckCircle2 :size="17" class="shrink-icon" />
          <span>{{ dashboardNotice }}</span>
        </div>
        <div v-if="dashboardError" class="aah-alert aah-alert-rose msg-box">
          <AlertCircle :size="17" class="shrink-icon" />
          <span>{{ dashboardError }}</span>
        </div>

        <!-- 顶部信息卡片组 -->
        <div class="dash-grid">
          <div class="aah-card stat-card">
            <div class="stat-head">
              <span class="stat-label">
                <Coins :size="16" class="text-emerald" />
                <span>当前可用 GP 余额（令牌）</span>
              </span>
              <button
                type="button"
                class="icon-btn"
                title="刷新余额"
                :disabled="refreshingBalance"
                @click="handleRefreshBalance"
              >
                <RefreshCw :size="15" :class="{ spin: refreshingBalance }" />
              </button>
            </div>
            <div class="balance-num aah-mono">{{ Number(state.balance ?? 0).toLocaleString('en-US') }}</div>
            <div class="stat-foot">{{ tierBadge.quotaDesc }}</div>
          </div>

          <div class="aah-card stat-card">
            <div class="stat-head">
              <span class="stat-label">
                <User :size="16" class="text-indigo" />
                <span>账户信息</span>
              </span>
            </div>
            <div class="meta-rows">
              <div class="meta-row">
                <span>注册时间</span>
                <span class="aah-mono">{{ formatDate(state.user?.created_at) }}</span>
              </div>
              <div class="meta-row">
                <span>最近使用</span>
                <span class="aah-mono">{{ formatDate(state.user?.last_used_at) }}</span>
              </div>
              <div class="meta-row">
                <span>当前 API 服务</span>
                <span class="aah-mono truncate">{{ state.apiBase }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 账号绑定与频道助推权益 -->
        <section class="aah-card perks-card">
          <div class="card-header">
            <div>
              <h2>账号绑定与配额升级权益</h2>
              <p>以 Telegram 为主身份体系：绑定 Telegram 享 7 天满额容量，助推官方频道更可免费解锁 5x VIP。</p>
            </div>
          </div>

          <div class="perks-grid">
            <!-- Telegram / Google 绑定卡 -->
            <div class="perk-box">
              <div class="perk-top">
                <span class="perk-title">账号互联（Telegram / Google）</span>
                <span
                  class="aah-badge"
                  :class="state.user?.telegram_id ? 'aah-badge-emerald' : 'aah-badge-amber'"
                >
                  {{ state.user?.telegram_id ? '已享标准配额' : '未绑定 TG' }}
                </span>
              </div>

              <template v-if="!state.user?.telegram_id">
                <p class="perk-desc">
                  当前为纯 Google 基础账号（容量上限为 1 天）。绑定一个未注册的 Telegram 账号后立即升级为 7 天标准全额容量；若你的 Telegram 已注册过，请直接退出并用 Telegram 登录。
                </p>
                <div class="perk-actions">
                  <button
                    type="button"
                    class="aah-btn aah-btn-telegram"
                    :disabled="bindingTg"
                    @click="handleBindTelegram"
                  >
                    <Loader2 v-if="bindingTg" :size="15" class="spin" />
                    <Send v-else :size="15" />
                    <span>绑定 Telegram 升级满额</span>
                  </button>
                </div>
              </template>

              <template v-else>
                <p class="perk-desc">
                  已绑定 Telegram（ID: <code class="aah-mono">{{ state.user.telegram_id }}</code>）。
                  <template v-if="state.user.google_id">
                    当前也已关联 Google 账号，你可以随时无条件改绑为其他 Google 账号。
                  </template>
                  <template v-else>
                    你也可以绑定一个 Google 账号，方便在没有 Telegram 的环境下快速登录同一账号。
                  </template>
                </p>
                <div class="perk-actions">
                  <button
                    type="button"
                    class="aah-btn aah-btn-secondary"
                    :disabled="bindingGoogle"
                    @click="handleBindGoogle"
                  >
                    <Loader2 v-if="bindingGoogle" :size="15" class="spin" />
                    <span>{{ state.user.google_id ? '改绑 Google 账号' : '绑定 Google 账号' }}</span>
                  </button>
                </div>
              </template>
            </div>

            <!-- 频道助推 VIP 卡 -->
            <div class="perk-box perk-box-boost">
              <div class="perk-top">
                <span class="perk-title">
                  <Rocket :size="15" class="text-amber" />
                  <span>助推官方 Telegram 频道</span>
                </span>
                <span
                  class="aah-badge"
                  :class="state.boosted ? 'aah-badge-amber' : ''"
                >
                  {{
                    state.boosted
                      ? `已助推 ${state.boostCount || 1} 次 · ${Math.min((state.boostCount || 1) + 1, 5)}x 生效`
                      : '每助推 1 次 +1x · 最高 5x'
                  }}
                </span>
              </div>

              <p class="perk-desc">
                <template v-if="!state.user?.telegram_id">
                  绑定 Telegram 账号后，为官方频道 <code>@{{ boostChannelSlug }}</code> 送出助推（Boost），配额按助推次数递增：<strong>1 次 = 2x、2 次 = 3x、3 次 = 4x、4 次封顶 5x（3,024,000 上限）</strong>。
                </template>
                <template v-else-if="state.boosted">
                  感谢支持！系统已检测到你正在助推 <code>@{{ boostChannelSlug }}</code> <strong>{{ state.boostCount || 1 }} 次</strong>，当前享有 <strong>{{ Math.min((state.boostCount || 1) + 1, 5) }}x</strong> 恢复速率与容量上限（最多 4 次达 5x 满额）。
                </template>
                <template v-else>
                  如果你拥有 Telegram Premium，前往为官方频道 <code>@{{ boostChannelSlug }}</code> 助推后点击右侧刷新，即可按助推次数解锁 <strong>2x ~ 5x VIP 配额</strong>（1~4 次递增，取消助推后自动恢复标准档）。
                </template>
              </p>

              <div class="perk-actions">
                <a
                  :href="boostChannelUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="aah-btn aah-btn-primary"
                >
                  <Rocket :size="15" />
                  <span>前往助推 @{{ boostChannelSlug }}</span>
                  <ExternalLink :size="14" />
                </a>
                <button
                  v-if="state.user?.telegram_id"
                  type="button"
                  class="aah-btn aah-btn-secondary"
                  :disabled="refreshingBoost"
                  @click="handleRefreshBoost"
                >
                  <RefreshCw :size="15" :class="{ spin: refreshingBoost }" />
                  <span>刷新助推状态</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- API Key 管理 -->
        <section class="aah-card key-card">
          <div class="card-header">
            <div>
              <h2>API Key 管理</h2>
              <p>用于通过 REST API、Telegram Bot 或第三方脚本调用归档解析服务。</p>
            </div>
          </div>

          <div class="key-bar">
            <code class="key-value aah-mono">
              {{ showApiKey ? state.apiKey : maskedApiKey }}
            </code>
            <div class="key-actions">
              <button
                type="button"
                class="aah-btn aah-btn-secondary"
                @click="showApiKey = !showApiKey"
              >
                <EyeOff v-if="showApiKey" :size="15" />
                <Eye v-else :size="15" />
                <span>{{ showApiKey ? '隐藏' : '显示' }}</span>
              </button>
              <button type="button" class="aah-btn aah-btn-primary" @click="copyApiKey">
                <Check v-if="copiedKey" :size="15" />
                <Copy v-else :size="15" />
                <span>{{ copiedKey ? '已复制' : '复制' }}</span>
              </button>
              <button
                v-if="!confirmReset"
                type="button"
                class="aah-btn aah-btn-danger"
                @click="confirmReset = true"
              >
                <RotateCcw :size="15" />
                <span>重置 Key</span>
              </button>
              <div v-else class="confirm-group">
                <button
                  type="button"
                  class="aah-btn aah-btn-danger"
                  :disabled="resettingKey"
                  @click="handleResetKey"
                >
                  <Loader2 v-if="resettingKey" :size="14" class="spin" />
                  <span>确认重置（旧 Key 立即失效）</span>
                </button>
                <button
                  type="button"
                  class="aah-btn aah-btn-secondary"
                  @click="confirmReset = false"
                >
                  取消
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- 在线归档解析器 -->
        <section class="aah-card parser-card">
          <div class="card-header">
            <div>
              <h2>在线归档解析器</h2>
              <p>平台统一解析原档（可无损切换为 1280x 重采样且不额外消耗 GP）。粘贴画廊链接即可获取下载链接。</p>
            </div>
          </div>

          <!-- 持久化下载偏好设置（自动保存到本地浏览器） -->
          <div class="prefs-bar">
            <div class="prefs-meta">
              <span class="prefs-title">默认下载偏好</span>
              <span class="prefs-hint">自动记住，解析后也可随时切换 · 当前：{{ currentVariantLabel }}</span>
            </div>
            <div class="prefs-controls">
              <div class="seg-buttons">
                <button
                  type="button"
                  class="seg-btn"
                  :class="{ active: !downloadResampled }"
                  @click="saveDownloadPrefs({ resampled: false })"
                >
                  原档
                </button>
                <button
                  type="button"
                  class="seg-btn"
                  :class="{ active: downloadResampled }"
                  @click="saveDownloadPrefs({ resampled: true })"
                >
                  重采样 1280x
                </button>
              </div>
              <div class="seg-buttons">
                <button
                  type="button"
                  class="seg-btn"
                  :class="{ active: downloadJpTitle }"
                  @click="saveDownloadPrefs({ jpTitle: true })"
                >
                  日语标题
                </button>
                <button
                  type="button"
                  class="seg-btn"
                  :class="{ active: !downloadJpTitle }"
                  @click="saveDownloadPrefs({ jpTitle: false })"
                >
                  英文标题
                </button>
              </div>
            </div>
          </div>

          <form class="parser-form" @submit.prevent="handleParse">
            <div class="form-field">
              <label>快速粘贴画廊链接（自动识别 ID 与 Key）</label>
              <div class="url-input-wrap">
                <Link2 :size="16" class="url-icon" />
                <input
                  v-model="quickUrl"
                  type="text"
                  class="aah-input url-input"
                  placeholder="https://e-hentai.org/g/3858751/d3de60e849/"
                  @input="onQuickUrlInput"
                />
              </div>
            </div>

            <div class="parser-row">
              <div class="form-field">
                <label>Gallery ID</label>
                <input
                  v-model="galleryId"
                  type="text"
                  class="aah-input aah-mono"
                  placeholder="3858751"
                  required
                />
              </div>
              <div class="form-field">
                <label>Gallery Key (Token)</label>
                <input
                  v-model="galleryKey"
                  type="text"
                  class="aah-input aah-mono"
                  placeholder="d3de60e849"
                  required
                />
              </div>
            </div>

            <div class="parser-footer">
              <label class="checkbox-label">
                <input v-model="forceParse" type="checkbox" />
                <span>强制重新解析（忽略 7 天私有缓存）</span>
              </label>

              <button type="submit" class="aah-btn aah-btn-primary" :disabled="parsing">
                <Loader2 v-if="parsing" :size="16" class="spin" />
                <Download v-else :size="16" />
                <span>{{ parsing ? '正在分配节点解析…' : '立即解析归档' }}</span>
              </button>
            </div>
          </form>

          <div v-if="parseError" class="aah-alert aah-alert-rose parse-feedback">
            <AlertCircle :size="17" class="shrink-icon" />
            <span>{{ parseError }}</span>
          </div>

          <div v-if="parseResult && parseResult.archive_url" class="parse-result">
            <div class="result-top">
              <div class="result-badges">
                <span class="aah-badge aah-badge-emerald">解析成功</span>
                <span v-if="parseResult.cached" class="aah-badge aah-badge-sky">命中缓存</span>
                <span v-else-if="typeof parseResult.gp_cost === 'number'" class="aah-badge aah-badge-amber">
                  消耗 {{ parseResult.gp_cost }} GP
                </span>
                <span v-if="isHathArchiveUrl(parseResult.archive_url)" class="aah-badge aah-badge-indigo">
                  {{ currentVariantLabel }}
                </span>
              </div>
              <span class="result-time aah-mono">{{ parseResult.gid }}/{{ parseResult.token }}</span>
            </div>

            <div v-if="isHathArchiveUrl(parseResult.archive_url)" class="variant-controls">
              <div class="variant-group">
                <span class="variant-label">归档画质</span>
                <div class="seg-buttons">
                  <button
                    type="button"
                    class="seg-btn"
                    :class="{ active: !downloadResampled }"
                    @click="saveDownloadPrefs({ resampled: false })"
                  >
                    原档 (Original)
                  </button>
                  <button
                    type="button"
                    class="seg-btn"
                    :class="{ active: downloadResampled }"
                    @click="saveDownloadPrefs({ resampled: true })"
                  >
                    重采样 (1280x)
                  </button>
                </div>
              </div>

              <div class="variant-group">
                <span class="variant-label">压缩包标题</span>
                <div class="seg-buttons">
                  <button
                    type="button"
                    class="seg-btn"
                    :class="{ active: downloadJpTitle }"
                    @click="saveDownloadPrefs({ jpTitle: true })"
                  >
                    日语标题
                  </button>
                  <button
                    type="button"
                    class="seg-btn"
                    :class="{ active: !downloadJpTitle }"
                    @click="saveDownloadPrefs({ jpTitle: false })"
                  >
                    英文 / 默认标题
                  </button>
                </div>
              </div>
            </div>

            <div class="result-url aah-mono">{{ effectiveArchiveUrl }}</div>

            <div class="result-actions">
              <a
                :href="effectiveArchiveUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="aah-btn aah-btn-primary"
                @click="handleDownloadLink($event, effectiveArchiveUrl)"
              >
                <Download :size="15" />
                <span>下载{{ downloadResampled ? '重采样归档 (1280x)' : '原档归档' }}</span>
              </a>
              <button
                type="button"
                class="aah-btn aah-btn-secondary"
                @click="copyText(effectiveArchiveUrl)"
              >
                <Copy :size="15" />
                <span>复制链接</span>
              </button>
            </div>
          </div>

          <div v-if="parseHistory.length > 1" class="history-box">
            <h3>本次会话解析记录</h3>
            <div class="history-list">
              <div v-for="(h, idx) in parseHistory" :key="idx" class="history-item">
                <div class="history-meta">
                  <span class="aah-mono">{{ h.gid }}/{{ h.token }}</span>
                  <span class="history-time">{{ h.at }}</span>
                </div>
                <div class="history-actions">
                  <span v-if="h.cached" class="aah-badge aah-badge-sky">缓存</span>
                  <span v-else-if="typeof h.gp_cost === 'number'" class="aah-badge aah-badge-amber">
                    {{ h.gp_cost }} GP
                  </span>
                  <a
                    v-if="h.archive_url"
                    :href="formatHistoryDownloadUrl(h.archive_url)"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="history-link"
                    @click="handleDownloadLink($event, formatHistoryDownloadUrl(h.archive_url))"
                  >
                    下载
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 我的工作节点（仅节点拥有者及以上可见，严格归属权隔离） -->
        <MyNodesPanel v-if="canViewMonitor" />
      </template>
    </div>

    <SiteFooter />
  </div>
</template>

<style scoped>
.auth-hero {
  text-align: center;
  max-width: 600px;
  margin: 0 auto 28px;
}

.auth-hero .aah-page-desc {
  margin: 0 auto;
}

.auth-card {
  max-width: 540px;
  margin: 0 auto;
  padding: 24px;
}

.auth-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding: 5px;
  border-radius: 14px;
  background: rgba(2, 6, 23, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.14);
  margin-bottom: 20px;
}

.auth-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 9px 10px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  color: #94a3b8;
  background: transparent;
  border: 0;
  cursor: pointer;
  transition: all 0.18s ease;
}

.auth-tab:hover {
  color: #e2e8f0;
}

.auth-tab.active {
  background: rgba(99, 102, 241, 0.22);
  color: #ffffff;
  box-shadow: inset 0 0 0 1px rgba(129, 140, 248, 0.35);
}

.msg-box {
  margin-bottom: 18px;
}

.shrink-icon {
  flex-shrink: 0;
  margin-top: 2px;
}

.tab-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.oauth-buttons {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.oauth-btn {
  width: 100%;
  justify-content: flex-start;
  padding: 14px 18px;
  gap: 14px;
  text-align: left;
  white-space: normal;
}

.oauth-btn-text {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.oauth-btn-text strong {
  font-size: 15px;
  line-height: 1.25;
}

.oauth-btn-text small {
  font-size: 12px;
  font-weight: 400;
  opacity: 0.82;
}

.google-btn {
  background: rgba(30, 41, 59, 0.72);
  border-color: rgba(148, 163, 184, 0.26);
}

.google-svg {
  flex-shrink: 0;
}

.tier-preview {
  padding: 14px 16px;
  border-radius: 14px;
  background: rgba(2, 6, 23, 0.56);
  border: 1px solid rgba(148, 163, 184, 0.14);
  font-size: 12.5px;
  color: #94a3b8;
}

.tier-preview-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 700;
  color: #e2e8f0;
  margin-bottom: 8px;
}

.tier-preview ul {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  line-height: 1.55;
}

.tier-preview strong {
  color: #e2e8f0;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.form-field label {
  font-size: 13px;
  font-weight: 600;
  color: #cbd5e1;
}

.panel-desc {
  font-size: 14px;
  color: #94a3b8;
  margin: 0;
  line-height: 1.65;
}

.submit-btn {
  width: 100%;
  padding: 12px;
}

.server-footer {
  margin-top: 22px;
  padding-top: 16px;
  border-top: 1px solid rgba(148, 163, 184, 0.12);
}

.server-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #64748b;
  background: none;
  border: 0;
  cursor: pointer;
  padding: 0;
}

.server-toggle:hover {
  color: #cbd5e1;
}

.server-editor {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}

/* Dashboard */
.dash-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 24px;
}

.dash-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.dash-meta {
  font-size: 13px;
  color: #94a3b8;
  margin: 0;
}

.dash-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.dash-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 18px;
  margin-bottom: 20px;
}

.stat-card {
  padding: 22px;
}

.stat-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.stat-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  color: #cbd5e1;
}

.text-emerald {
  color: #34d399;
}

.text-indigo {
  color: #818cf8;
}

.text-amber {
  color: #fbbf24;
}

.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  background: rgba(30, 41, 59, 0.65);
  color: #cbd5e1;
  cursor: pointer;
}

.icon-btn:hover {
  color: #ffffff;
  border-color: rgba(129, 140, 248, 0.45);
}

.balance-num {
  font-size: 38px;
  font-weight: 800;
  color: #34d399;
  line-height: 1.1;
  margin-bottom: 8px;
}

.stat-foot {
  font-size: 12px;
  color: #94a3b8;
}

.meta-rows {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.meta-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
  color: #94a3b8;
}

.meta-row span:last-child {
  color: #e2e8f0;
  text-align: right;
}

.truncate {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.perks-card,
.key-card,
.parser-card {
  padding: 24px;
  margin-bottom: 20px;
}

.card-header {
  margin-bottom: 18px;
}

.card-header h2 {
  font-size: 18px;
  font-weight: 700;
  color: #f8fafc;
  margin: 0 0 6px;
}

.card-header p {
  font-size: 14px;
  color: #94a3b8;
  margin: 0;
}

.perks-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 16px;
}

.perk-box {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 14px;
  padding: 18px;
  border-radius: 14px;
  background: rgba(2, 6, 23, 0.56);
  border: 1px solid rgba(148, 163, 184, 0.16);
}

.perk-box-boost {
  border-color: rgba(245, 158, 11, 0.28);
  background:
    radial-gradient(circle at 100% 0%, rgba(245, 158, 11, 0.08), transparent 60%),
    rgba(2, 6, 23, 0.56);
}

.perk-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.perk-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
  font-weight: 700;
  color: #f8fafc;
}

.perk-desc {
  font-size: 13px;
  line-height: 1.65;
  color: #94a3b8;
  margin: 0;
}

.perk-desc strong {
  color: #fde68a;
}

.perk-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.key-bar {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.key-value {
  display: block;
  padding: 13px 16px;
  border-radius: 12px;
  background: rgba(2, 6, 23, 0.8);
  border: 1px solid rgba(148, 163, 184, 0.18);
  color: #a5b4fc;
  font-size: 14px;
  word-break: break-all;
}

.key-actions,
.confirm-group {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.parser-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.prefs-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  margin-bottom: 18px;
  border-radius: 14px;
  background: rgba(2, 6, 23, 0.56);
  border: 1px solid rgba(148, 163, 184, 0.14);
}

.prefs-meta {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.prefs-title {
  font-size: 13px;
  font-weight: 700;
  color: #f8fafc;
}

.prefs-hint {
  font-size: 12px;
  color: #94a3b8;
}

.prefs-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.url-input-wrap {
  position: relative;
}

.url-icon {
  position: absolute;
  left: 14px;
  top: 50%;
  transform: translateY(-50%);
  color: #64748b;
  pointer-events: none;
}

.url-input {
  padding-left: 38px;
}

.parser-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 14px;
}

.parser-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}

.checkbox-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #cbd5e1;
  cursor: pointer;
}

.parse-feedback {
  margin-top: 16px;
}

.parse-result {
  margin-top: 20px;
  padding: 18px;
  border-radius: 14px;
  background: rgba(16, 185, 129, 0.08);
  border: 1px solid rgba(16, 185, 129, 0.25);
}

.result-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.result-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.result-time {
  font-size: 12px;
  color: #94a3b8;
}

.result-url {
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(2, 6, 23, 0.72);
  font-size: 12px;
  color: #e2e8f0;
  word-break: break-all;
  margin-bottom: 14px;
}

.variant-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(2, 6, 23, 0.52);
  border: 1px solid rgba(148, 163, 184, 0.14);
  margin-bottom: 12px;
}

.variant-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.variant-label {
  font-size: 12px;
  font-weight: 600;
  color: #94a3b8;
}

.seg-buttons {
  display: inline-flex;
  padding: 3px;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.9);
  border: 1px solid rgba(148, 163, 184, 0.18);
  gap: 3px;
}

.seg-btn {
  padding: 5px 11px;
  border-radius: 7px;
  border: 0;
  background: transparent;
  color: #94a3b8;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.16s ease;
}

.seg-btn:hover {
  color: #f8fafc;
}

.seg-btn.active {
  background: rgba(99, 102, 241, 0.28);
  color: #ffffff;
}

.result-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.history-box {
  margin-top: 24px;
  padding-top: 18px;
  border-top: 1px solid rgba(148, 163, 184, 0.14);
}

.history-box h3 {
  font-size: 14px;
  font-weight: 700;
  color: #cbd5e1;
  margin: 0 0 12px;
}

.history-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.history-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 10px;
  background: rgba(2, 6, 23, 0.55);
  border: 1px solid rgba(148, 163, 184, 0.12);
  font-size: 13px;
}

.history-meta {
  display: flex;
  align-items: center;
  gap: 10px;
}

.history-time {
  font-size: 12px;
  color: #64748b;
}

.history-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.history-link {
  color: #818cf8;
  font-weight: 600;
  text-decoration: none;
}

.history-link:hover {
  text-decoration: underline;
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
