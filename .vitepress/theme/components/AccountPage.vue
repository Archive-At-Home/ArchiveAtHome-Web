<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  RotateCcw,
  Send,
  Settings2,
  Shield,
  Sparkles,
  User,
} from 'lucide-vue-next'
import SiteFooter from './SiteFooter.vue'
import {
  DEFAULT_API_BASE,
  EMAIL_AUTH_RESERVED,
  buildArchiveVariantUrl,
  isHathArchiveUrl,
  type ParseResult,
  useAuthStore,
} from '../lib/api'

const {
  state,
  isLoggedIn,
  isSiteAdmin,
  initAuthFromStorage,
  setApiBase,
  logoutUser,
  refreshProfile,
  refreshBalance,
  resetUserApiKey,
  loginWithEmail,
  registerWithEmail,
  getTelegramLoginUrl,
  consumeTelegramCallback,
  parseGallery,
  extractGalleryInput,
} = useAuthStore()

// Auth form state
const authTab = ref<'telegram' | 'email' | 'apikey'>('telegram')
const emailMode = ref<'login' | 'register'>('login')
const email = ref('')
const password = ref('')
const nickname = ref('')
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

function handleTelegramLogin() {
  authError.value = ''
  const target = getTelegramLoginUrl('/account.html')
  window.location.href = target
}

async function handleEmailSubmit() {
  authError.value = ''
  authSuccess.value = ''
  if (!email.value.trim() || !password.value) {
    authError.value = '请填写完整的邮箱与密码'
    return
  }
  if (emailMode.value === 'register' && password.value.length < 6) {
    authError.value = '注册密码长度至少为 6 位'
    return
  }

  submitting.value = true
  try {
    if (emailMode.value === 'login') {
      await loginWithEmail(email.value, password.value)
      authSuccess.value = '登录成功'
    } else {
      await registerWithEmail(email.value, password.value, nickname.value)
      authSuccess.value = '注册成功，已自动登录'
    }
    password.value = ''
  } catch (err: any) {
    if (err?.status === 404) {
      authError.value = '当前后端暂未开启邮箱注册/登录功能，请使用 Telegram 一键登录。'
    } else {
      authError.value = err?.message || '操作失败，请检查输入信息'
    }
  } finally {
    submitting.value = false
  }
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
    const handled = await consumeTelegramCallback()
    if (handled) {
      dashboardNotice.value = 'Telegram 登录成功'
    }
  } catch (err: any) {
    authError.value = err?.message || 'Telegram 回调认证失败，请重试'
  }
})
</script>

<template>
  <div>
    <div class="aah-container-narrow">
      <!-- 未登录：认证入口 -->
      <template v-if="!isLoggedIn">
        <div class="auth-hero">
          <span class="aah-badge aah-badge-indigo">账户系统</span>
          <h1 class="aah-page-title">登录 Archive-At-Home</h1>
          <p class="aah-page-desc">
            使用 Telegram 一键登录以管理您的 API Key、查看 GP 配额并使用在线归档解析器。
          </p>
        </div>

        <div class="aah-card auth-card">
          <div class="auth-tabs" role="tablist">
            <button
              type="button"
              class="auth-tab"
              :class="{ active: authTab === 'telegram' }"
              @click="authTab = 'telegram'; authError = ''"
            >
              <Send :size="15" />
              <span>Telegram 登录</span>
            </button>
            <button
              v-if="EMAIL_AUTH_RESERVED"
              type="button"
              class="auth-tab"
              :class="{ active: authTab === 'email' }"
              @click="authTab = 'email'; authError = ''"
            >
              <Mail :size="15" />
              <span>邮箱登录 / 注册</span>
            </button>
            <button
              type="button"
              class="auth-tab"
              :class="{ active: authTab === 'apikey' }"
              @click="authTab = 'apikey'; authError = ''"
            >
              <KeyRound :size="15" />
              <span>API Key</span>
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

          <!-- Tab 1: Telegram -->
          <div v-if="authTab === 'telegram'" class="tab-panel">
            <div class="tg-box">
              <div class="tg-icon-wrap">
                <Send :size="26" />
              </div>
              <h2>使用 Telegram 快速登录</h2>
              <p>
                点击下方按钮将跳转到官方认证页完成 Telegram OAuth 验证，成功后自动返回本站并同步您的账户与 API Key。
              </p>
              <button type="button" class="aah-btn aah-btn-telegram tg-btn" @click="handleTelegramLogin">
                <Send :size="17" />
                <span>前往 Telegram 登录</span>
              </button>
            </div>
          </div>

          <!-- Tab 2: Email (Reserved) -->
          <form v-else-if="authTab === 'email'" class="tab-panel" @submit.prevent="handleEmailSubmit">
            <div class="aah-alert aah-alert-indigo email-hint">
              <Sparkles :size="16" class="shrink-icon" />
              <span>
                已预留邮箱注册/登录前端能力，直接对接 <code>/auth/login</code> 与 <code>/auth/register</code>。若后端暂未开启邮箱认证，请使用 Telegram 登录。
              </span>
            </div>

            <div class="mode-switch">
              <button
                type="button"
                class="mode-btn"
                :class="{ active: emailMode === 'login' }"
                @click="emailMode = 'login'; authError = ''"
              >
                邮箱登录
              </button>
              <button
                type="button"
                class="mode-btn"
                :class="{ active: emailMode === 'register' }"
                @click="emailMode = 'register'; authError = ''"
              >
                注册新账号
              </button>
            </div>

            <div class="form-field">
              <label>邮箱地址</label>
              <input
                v-model="email"
                type="email"
                class="aah-input"
                placeholder="you@example.com"
                autocomplete="email"
                required
              />
            </div>

            <div v-if="emailMode === 'register'" class="form-field">
              <label>昵称（选填）</label>
              <input
                v-model="nickname"
                type="text"
                class="aah-input"
                placeholder="显示在控制台的昵称"
                autocomplete="nickname"
              />
            </div>

            <div class="form-field">
              <label>密码</label>
              <input
                v-model="password"
                type="password"
                class="aah-input"
                :placeholder="emailMode === 'register' ? '至少 6 位密码' : '输入您的密码'"
                :autocomplete="emailMode === 'register' ? 'new-password' : 'current-password'"
                required
              />
            </div>

            <button type="submit" class="aah-btn aah-btn-primary submit-btn" :disabled="submitting">
              <Loader2 v-if="submitting" :size="16" class="spin" />
              <span>{{ emailMode === 'login' ? '登录账户' : '注册并登录' }}</span>
            </button>
          </form>

          <!-- Tab 3: API Key -->
          <form v-else class="tab-panel" @submit.prevent="handleApiKeyLogin">
            <p class="panel-desc">
              如果您已通过 Telegram Bot 或其他方式获得 API Key（以 <code>sk-</code> 开头），可直接粘贴以登录控制台。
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

      <!-- 已登录：账户控制台 + 在线归档解析 -->
      <template v-else>
        <div class="dash-header">
          <div>
            <div class="dash-badges">
              <span class="aah-badge" :class="statusBadge.cls">{{ statusBadge.text }}</span>
              <span class="aah-badge aah-badge-indigo">Lv.{{ state.user?.level ?? 0 }}</span>
              <span class="aah-badge aah-badge-sky">{{ state.user?.provider || 'user' }}</span>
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
            <template v-if="isSiteAdmin">
              <a href="/stats" class="aah-btn aah-btn-secondary">
                <BarChart3 :size="15" />
                <span>访客统计</span>
              </a>
              <a href="/admin" class="aah-btn aah-btn-secondary">
                <Shield :size="15" />
                <span>管理后台</span>
              </a>
            </template>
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
            <div class="balance-num aah-mono">{{ state.balance ?? 0 }}</div>
            <div class="stat-foot">令牌桶会按用户等级自动恢复</div>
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
                <span>当前节点后端</span>
                <span class="aah-mono truncate">{{ state.apiBase }}</span>
              </div>
            </div>
          </div>
        </div>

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

            <!-- 画质与标题语言切换（无需重新消耗 GP，实时修改 H@H 参数位） -->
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
                  >
                    下载
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>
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
  max-width: 520px;
  margin: 0 auto;
  padding: 24px;
}

.auth-tabs {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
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

.tg-box {
  text-align: center;
  padding: 16px 8px 8px;
}

.tg-icon-wrap {
  width: 58px;
  height: 58px;
  margin: 0 auto 16px;
  border-radius: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(14, 165, 233, 0.16);
  border: 1px solid rgba(56, 189, 248, 0.32);
  color: #38bdf8;
}

.tg-box h2 {
  font-size: 19px;
  font-weight: 700;
  margin: 0 0 8px;
  color: #f8fafc;
}

.tg-box p {
  font-size: 14px;
  line-height: 1.65;
  color: #94a3b8;
  margin: 0 0 22px;
}

.tg-btn {
  width: 100%;
  padding: 13px 20px;
  font-size: 15px;
}

.email-hint {
  font-size: 13px;
}

.mode-switch {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.mode-btn {
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  background: rgba(15, 23, 42, 0.5);
  color: #94a3b8;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.mode-btn.active {
  border-color: rgba(129, 140, 248, 0.5);
  background: rgba(99, 102, 241, 0.16);
  color: #f8fafc;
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
  color: #64748b;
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
