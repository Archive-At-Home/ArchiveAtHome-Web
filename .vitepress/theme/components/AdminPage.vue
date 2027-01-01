<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Info,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  Save,
  Search,
  Send,
  Server,
  Shield,
  UserCog,
} from 'lucide-vue-next'
import SiteFooter from './SiteFooter.vue'
import { type AdminHealthResponse, type UserProfile, useAuthStore } from '../lib/api'

const {
  state,
  isLoggedIn,
  isSiteAdmin,
  initAuthFromStorage,
  adminLogin,
  adminLogout,
  adminGetHealth,
  adminGetUser,
  adminSetUserStatus,
  adminSetUserLevel,
} = useAuthStore()

// Optional manual token fallback (for local dev or before CF env ADMIN_TOKEN is filled)
const showManualToken = ref(false)
const tokenInput = ref('')
const loggingIn = ref(false)
const tokenNotConfigured = ref(false)

// Health & nodes
const health = ref<AdminHealthResponse | null>(null)
const loadingHealth = ref(false)
const adminNotice = ref('')
const adminError = ref('')

// User management
const searchUserId = ref('')
const searchingUser = ref(false)
const targetProfile = ref<UserProfile | null>(null)
const editStatus = ref<'active' | 'suspended' | 'banned'>('active')
const editLevel = ref<number>(0)
const savingStatus = ref(false)
const savingLevel = ref(false)

const nodeList = computed(() => {
  if (!health.value?.nodes) return []
  return Object.entries(health.value.nodes).map(([id, info]) => ({
    id,
    ...info,
  }))
})

const freeQuotaCount = computed(
  () => nodeList.value.filter((n) => n.have_free_quota).length
)

const totalNodeGp = computed(() =>
  nodeList.value.reduce((acc, n) => acc + (Number(n.gp_balance) || 0), 0)
)

const connectionModeLabel = computed(() => {
  if (state.adminToken) return '直连模式（临时手动 Token）'
  if (health.value) return 'Cloudflare 自动免密代理'
  return '待配置 CF 环境变量 ADMIN_TOKEN'
})

function formatDate(iso?: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('zh-CN')
}

async function refreshHealth() {
  if (!isSiteAdmin.value) return
  loadingHealth.value = true
  adminError.value = ''
  tokenNotConfigured.value = false
  try {
    health.value = await adminGetHealth()
  } catch (err: any) {
    if (err?.code === 'ADMIN_TOKEN_NOT_CONFIGURED' || err?.status === 503 || err?.status === 404) {
      tokenNotConfigured.value = true
      health.value = null
    } else {
      adminError.value = err?.message || '获取节点状态失败'
      if (err?.status === 401 && state.adminToken) {
        adminLogout()
      }
    }
  } finally {
    loadingHealth.value = false
  }
}

async function handleManualTokenSubmit() {
  adminError.value = ''
  adminNotice.value = ''
  if (!tokenInput.value.trim()) {
    adminError.value = '请输入 Admin Token'
    return
  }
  loggingIn.value = true
  try {
    health.value = await adminLogin(tokenInput.value)
    tokenInput.value = ''
    tokenNotConfigured.value = false
    showManualToken.value = false
    adminNotice.value = '已通过临时手动 Token 连接后端管理接口'
  } catch (err: any) {
    adminError.value = err?.message || 'Token 验证失败'
  } finally {
    loggingIn.value = false
  }
}

function clearManualToken() {
  adminLogout()
  refreshHealth()
}

async function handleSearchUser() {
  adminError.value = ''
  adminNotice.value = ''
  if (!searchUserId.value.trim()) {
    adminError.value = '请输入要查询的用户 ID'
    return
  }
  searchingUser.value = true
  try {
    const profile = await adminGetUser(searchUserId.value)
    targetProfile.value = profile
    editStatus.value = (profile.user.status as 'active' | 'suspended' | 'banned') || 'active'
    editLevel.value = profile.user.level ?? 0
  } catch (err: any) {
    targetProfile.value = null
    if (err?.code === 'ADMIN_TOKEN_NOT_CONFIGURED' || err?.status === 503) {
      tokenNotConfigured.value = true
    } else {
      adminError.value = err?.message || '未找到该用户'
    }
  } finally {
    searchingUser.value = false
  }
}

async function handleUpdateStatus() {
  if (!targetProfile.value) return
  savingStatus.value = true
  adminError.value = ''
  adminNotice.value = ''
  try {
    const res = await adminSetUserStatus(targetProfile.value.user.id, editStatus.value)
    targetProfile.value = {
      ...targetProfile.value,
      user: { ...targetProfile.value.user, status: editStatus.value },
    }
    adminNotice.value = res.message || '用户状态已更新'
  } catch (err: any) {
    adminError.value = err?.message || '更新状态失败'
  } finally {
    savingStatus.value = false
  }
}

async function handleUpdateLevel() {
  if (!targetProfile.value) return
  savingLevel.value = true
  adminError.value = ''
  adminNotice.value = ''
  try {
    const lvl = Math.max(-1, Number(editLevel.value) || 0)
    const res = await adminSetUserLevel(targetProfile.value.user.id, lvl)
    const refreshed = await adminGetUser(targetProfile.value.user.id)
    targetProfile.value = refreshed
    editLevel.value = refreshed.user.level
    adminNotice.value = res.message || `用户等级已更新为 Lv.${lvl}`
  } catch (err: any) {
    adminError.value = err?.message || '更新等级失败'
  } finally {
    savingLevel.value = false
  }
}

onMounted(async () => {
  initAuthFromStorage()
  if (isSiteAdmin.value) {
    await refreshHealth()
  }
})

watch(isSiteAdmin, async (allowed) => {
  if (allowed) {
    await refreshHealth()
  }
})
</script>

<template>
  <div>
    <div class="aah-container-narrow">
      <!-- 权限守卫：仅允许 CF 环境变量 ADMIN_TG_IDS 中的管理员进入 -->
      <template v-if="!isSiteAdmin">
        <div class="admin-hero">
          <span class="aah-badge aah-badge-rose">
            <Lock :size="13" />
            <span>访问受限</span>
          </span>
          <h1 class="aah-page-title">仅限管理员访问</h1>
          <p class="aah-page-desc">
            管理后台仅对 Cloudflare 后台白名单（<code>ADMIN_TG_IDS</code>）中的管理员 Telegram 账号开放。
          </p>
        </div>

        <div class="aah-card login-card">
          <div v-if="state.loading" class="gate-loading">
            <Loader2 :size="20" class="spin text-indigo" />
            <span>正在验证管理员登录状态…</span>
          </div>
          <template v-else-if="isLoggedIn">
            <div class="aah-alert aah-alert-rose">
              <AlertCircle :size="17" class="shrink-icon" />
              <span>
                当前登录账号（{{ state.user?.nickname || state.user?.id }}
                <template v-if="state.user?.telegram_id">，TG ID: {{ state.user.telegram_id }}</template>
                ）不在管理员白名单中。
              </span>
            </div>
            <a href="/account" class="aah-btn aah-btn-secondary submit-btn">
              <span>返回账户控制台</span>
            </a>
          </template>
          <template v-else>
            <p class="token-tip">
              请先前往账户中心使用管理员 Telegram 账号完成登录，登录后将自动直进管理后台与访客统计，无需手动输入密码。
            </p>
            <a href="/account" class="aah-btn aah-btn-telegram submit-btn">
              <Send :size="16" />
              <span>前往 Telegram 登录</span>
            </a>
          </template>
        </div>
      </template>

      <!-- 管理员已登录：自动直进管理后台 -->
      <template v-else>
        <div class="admin-header">
          <div>
            <div class="badge-row">
              <span class="aah-badge aah-badge-emerald">
                <Shield :size="13" />
                <span>管理员 · TG {{ state.user?.telegram_id }}</span>
              </span>
              <span class="aah-badge aah-badge-indigo">{{ connectionModeLabel }}</span>
            </div>
            <h1 class="aah-page-title">平台管理后台</h1>
            <p class="aah-page-desc">
              管理员使用 Telegram 登录即可自动鉴权并调用节点监控与用户管理接口。
            </p>
          </div>

          <div class="header-actions">
            <a href="/stats" class="aah-btn aah-btn-secondary">
              <BarChart3 :size="15" />
              <span>访客统计</span>
            </a>
            <button
              type="button"
              class="aah-btn aah-btn-primary"
              :disabled="loadingHealth"
              @click="refreshHealth"
            >
              <RefreshCw :size="15" :class="{ spin: loadingHealth }" />
              <span>刷新节点</span>
            </button>
            <button
              v-if="state.adminToken"
              type="button"
              class="aah-btn aah-btn-danger"
              @click="clearManualToken"
            >
              <LogOut :size="15" />
              <span>清除临时 Token</span>
            </button>
          </div>
        </div>

        <!-- 尚未在 Cloudflare Pages 配置 ADMIN_TOKEN 时的友好配置指引 -->
        <div v-if="tokenNotConfigured" class="aah-alert aah-alert-amber msg-box setup-banner">
          <Info :size="18" class="shrink-icon" />
          <div class="setup-content">
            <strong>尚未检测到 Cloudflare 后端代理中的 <code>ADMIN_TOKEN</code>：</strong>
            <p>
              请前往 Cloudflare Pages 项目 → <strong>Settings → Environment variables</strong>，添加以下变量并重新部署即可实现完全免密直连：
            </p>
            <ul>
              <li><code>ADMIN_TG_IDS</code>（明文）：管理员 Telegram ID 列表，例如 <code>123456789</code>（多人用英文逗号分隔）</li>
              <li><code>ADMIN_TOKEN</code>（建议加密 Secret）：从后端服务器获取的管理员 Token</li>
            </ul>
            <button
              type="button"
              class="manual-toggle"
              @click="showManualToken = !showManualToken"
            >
              <KeyRound :size="14" />
              <span>本地测试或临时应急？手动填入一次 Admin Token</span>
              <ChevronUp v-if="showManualToken" :size="14" />
              <ChevronDown v-else :size="14" />
            </button>
          </div>
        </div>

        <!-- 可折叠的临时手动 Token 表单 -->
        <form
          v-if="showManualToken"
          class="aah-card manual-card"
          @submit.prevent="handleManualTokenSubmit"
        >
          <div class="form-field">
            <label>临时 Admin Token（仅保存在当前标签页 sessionStorage，用于本地测试）</label>
            <div class="search-row">
              <input
                v-model="tokenInput"
                type="password"
                class="aah-input aah-mono"
                placeholder="输入后端 ADMIN_TOKEN"
                required
              />
              <button type="submit" class="aah-btn aah-btn-primary" :disabled="loggingIn">
                <Loader2 v-if="loggingIn" :size="15" class="spin" />
                <span>连接</span>
              </button>
            </div>
          </div>
        </form>

        <div v-if="adminNotice" class="aah-alert aah-alert-emerald msg-box">
          <CheckCircle2 :size="17" class="shrink-icon" />
          <span>{{ adminNotice }}</span>
        </div>
        <div v-if="adminError" class="aah-alert aah-alert-rose msg-box">
          <AlertCircle :size="17" class="shrink-icon" />
          <span>{{ adminError }}</span>
        </div>

        <!-- 节点概览 KPI -->
        <div class="kpi-grid">
          <div class="aah-card kpi-card">
            <div class="kpi-label">在线工作节点</div>
            <div class="kpi-value text-indigo aah-mono">{{ health?.node_count ?? '—' }}</div>
          </div>
          <div class="aah-card kpi-card">
            <div class="kpi-label">拥有免费配额节点</div>
            <div class="kpi-value text-emerald aah-mono">{{ health ? freeQuotaCount : '—' }}</div>
          </div>
          <div class="aah-card kpi-card">
            <div class="kpi-label">节点可用 GP 总计</div>
            <div class="kpi-value text-amber aah-mono">{{ health ? totalNodeGp : '—' }}</div>
          </div>
        </div>

        <!-- 在线节点列表 -->
        <section class="aah-card section-card">
          <div class="section-head">
            <div class="section-title">
              <Server :size="18" class="text-indigo" />
              <h2>在线节点状态</h2>
            </div>
            <span class="aah-badge">{{ nodeList.length }} 个节点</span>
          </div>

          <div v-if="loadingHealth" class="empty-nodes">
            <Loader2 :size="24" class="spin text-indigo" />
            <p>正在获取在线节点状态…</p>
          </div>

          <div v-else-if="!nodeList.length" class="empty-nodes">
            <Cpu :size="28" />
            <p>{{ tokenNotConfigured ? '配置 Cloudflare ADMIN_TOKEN 后即可实时查看在线工作节点' : '当前没有已连接的工作节点' }}</p>
          </div>

          <div v-else class="nodes-grid">
            <div v-for="node in nodeList" :key="node.id" class="node-item">
              <div class="node-top">
                <span class="node-id aah-mono">{{ node.id }}</span>
                <span
                  class="aah-badge"
                  :class="node.have_free_quota ? 'aah-badge-emerald' : 'aah-badge-amber'"
                >
                  {{ node.have_free_quota ? '有免费配额' : '仅 GP' }}
                </span>
              </div>
              <div class="node-meta">
                <div><span>版本</span><strong class="aah-mono">{{ node.version || '—' }}</strong></div>
                <div><span>GP 余额</span><strong class="aah-mono">{{ node.gp_balance }}</strong></div>
                <div><span>GP 意愿</span><strong class="aah-mono">{{ node.gp_cost_willingness }} / 5</strong></div>
                <div><span>最后心跳</span><strong class="aah-mono">{{ formatDate(node.reported_at) }}</strong></div>
              </div>
            </div>
          </div>
        </section>

        <!-- 用户查询与管理 -->
        <section class="aah-card section-card">
          <div class="section-head">
            <div class="section-title">
              <UserCog :size="18" class="text-emerald" />
              <h2>用户查询与权限管理</h2>
            </div>
          </div>

          <form class="search-row" @submit.prevent="handleSearchUser">
            <input
              v-model="searchUserId"
              type="text"
              class="aah-input aah-mono"
              placeholder="输入用户 ID（例如 abc123）"
              required
            />
            <button type="submit" class="aah-btn aah-btn-primary" :disabled="searchingUser">
              <Loader2 v-if="searchingUser" :size="15" class="spin" />
              <Search v-else :size="15" />
              <span>查询用户</span>
            </button>
          </form>

          <div v-if="targetProfile" class="user-panel">
            <div class="user-summary">
              <div>
                <h3>{{ targetProfile.user.nickname || '未设置昵称' }}</h3>
                <p class="aah-mono user-sub">
                  ID: {{ targetProfile.user.id }} · Provider: {{ targetProfile.user.provider }}
                  <template v-if="targetProfile.user.telegram_id"> · TG: {{ targetProfile.user.telegram_id }}</template>
                  <template v-if="targetProfile.user.email"> · {{ targetProfile.user.email }}</template>
                </p>
              </div>
              <div class="user-pills">
                <span class="aah-badge aah-badge-emerald">余额 {{ targetProfile.balance }} GP</span>
                <span class="aah-badge aah-badge-indigo">Lv.{{ targetProfile.user.level }}</span>
                <span
                  class="aah-badge"
                  :class="
                    targetProfile.user.status === 'active'
                      ? 'aah-badge-emerald'
                      : targetProfile.user.status === 'suspended'
                        ? 'aah-badge-amber'
                        : 'aah-badge-rose'
                  "
                >
                  {{ targetProfile.user.status }}
                </span>
              </div>
            </div>

            <div class="controls-grid">
              <div class="control-box">
                <label>账号状态</label>
                <div class="control-row">
                  <select v-model="editStatus" class="aah-select">
                    <option value="active">active（正常）</option>
                    <option value="suspended">suspended（暂停）</option>
                    <option value="banned">banned（封禁）</option>
                  </select>
                  <button
                    type="button"
                    class="aah-btn aah-btn-secondary"
                    :disabled="savingStatus"
                    @click="handleUpdateStatus"
                  >
                    <Loader2 v-if="savingStatus" :size="14" class="spin" />
                    <Save v-else :size="14" />
                    <span>保存</span>
                  </button>
                </div>
              </div>

              <div class="control-box">
                <label>用户等级（-1=Google基础，0=标准，1+=VIP）</label>
                <div class="control-row">
                  <input
                    v-model.number="editLevel"
                    type="number"
                    min="-1"
                    max="99"
                    class="aah-input aah-mono"
                  />
                  <button
                    type="button"
                    class="aah-btn aah-btn-secondary"
                    :disabled="savingLevel"
                    @click="handleUpdateLevel"
                  >
                    <Loader2 v-if="savingLevel" :size="14" class="spin" />
                    <Save v-else :size="14" />
                    <span>保存</span>
                  </button>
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
.admin-hero {
  text-align: center;
  max-width: 600px;
  margin: 0 auto 28px;
}

.admin-hero .aah-page-desc {
  margin: 0 auto;
}

.login-card {
  max-width: 480px;
  margin: 0 auto;
  padding: 26px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.badge-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.msg-box {
  margin-bottom: 18px;
}

.shrink-icon {
  flex-shrink: 0;
  margin-top: 2px;
}

.setup-banner p {
  margin: 6px 0;
}

.setup-banner ul {
  margin: 6px 0 12px;
  padding-left: 18px;
  line-height: 1.7;
}

.manual-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 9px;
  border: 1px solid rgba(245, 158, 11, 0.35);
  background: rgba(245, 158, 11, 0.14);
  color: #fde68a;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.manual-toggle:hover {
  background: rgba(245, 158, 11, 0.24);
}

.manual-card {
  padding: 20px;
  margin-bottom: 20px;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.form-field label {
  font-size: 13px;
  font-weight: 600;
  color: #cbd5e1;
}

.token-tip {
  font-size: 14px;
  line-height: 1.65;
  color: #94a3b8;
  text-align: center;
  margin: 0;
}

.submit-btn {
  width: 100%;
  padding: 12px;
}

.gate-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 16px 0;
  color: #94a3b8;
  font-size: 14px;
}

.admin-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 24px;
}

.header-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 16px;
  margin-bottom: 22px;
}

.kpi-card {
  padding: 22px;
}

.kpi-label {
  font-size: 13px;
  color: #94a3b8;
  margin-bottom: 8px;
}

.kpi-value {
  font-size: 30px;
  font-weight: 800;
}

.text-indigo {
  color: #818cf8;
}

.text-emerald {
  color: #34d399;
}

.text-amber {
  color: #fbbf24;
}

.section-card {
  padding: 24px;
  margin-bottom: 20px;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18px;
}

.section-title {
  display: flex;
  align-items: center;
  gap: 9px;
}

.section-title h2 {
  font-size: 18px;
  font-weight: 700;
  color: #f8fafc;
  margin: 0;
}

.empty-nodes {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  text-align: center;
  padding: 36px 16px;
  color: #64748b;
}

.nodes-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 14px;
}

.node-item {
  padding: 16px;
  border-radius: 14px;
  background: rgba(2, 6, 23, 0.58);
  border: 1px solid rgba(148, 163, 184, 0.14);
}

.node-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}

.node-id {
  font-weight: 700;
  color: #f8fafc;
}

.node-meta {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
}

.node-meta > div {
  display: flex;
  justify-content: space-between;
  color: #94a3b8;
}

.node-meta strong {
  color: #e2e8f0;
  font-weight: 600;
}

.search-row {
  display: flex;
  gap: 10px;
}

.user-panel {
  margin-top: 20px;
  padding: 18px;
  border-radius: 14px;
  background: rgba(2, 6, 23, 0.58);
  border: 1px solid rgba(148, 163, 184, 0.16);
}

.user-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 16px;
  margin-bottom: 16px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.12);
}

.user-summary h3 {
  font-size: 17px;
  font-weight: 700;
  color: #f8fafc;
  margin: 0 0 4px;
}

.user-sub {
  font-size: 12px;
  color: #94a3b8;
  margin: 0;
}

.user-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.controls-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 16px;
}

.control-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.control-box label {
  font-size: 13px;
  font-weight: 600;
  color: #cbd5e1;
}

.control-row {
  display: flex;
  gap: 8px;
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
