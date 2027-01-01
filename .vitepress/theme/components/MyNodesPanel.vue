<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  Send,
  Server,
  ShieldCheck,
} from 'lucide-vue-next'
import { type MyNodeItem, getNodeQuotaBadge, useAuthStore } from '../lib/api'

const { isLoggedIn, state, getMyNodes, updateMyNodeOverride, sendMyNodeRemoteConfig } = useAuthStore()

const loading = ref(false)
const controlSupported = ref(true)
const nodes = ref<MyNodeItem[]>([])
const notice = ref('')
const error = ref('')
const savingId = ref('')
const activeMode = reactive<Record<string, 'schedule' | 'remote'>>({})

interface DraftState {
  paused: boolean
  free_quota_only: boolean
  gp_cost_willingness: number
  max_daily_gp: number
  secret: string
  cookie: string
}

const drafts = reactive<Record<string, DraftState>>({})

function initDrafts(list: MyNodeItem[]) {
  for (const n of list) {
    if (!activeMode[n.node_id]) {
      activeMode[n.node_id] = n.info?.remote_control_enabled ? 'remote' : 'schedule'
    }
    drafts[n.node_id] = {
      paused: Boolean(n.override?.paused ?? n.info?.paused ?? false),
      free_quota_only: Boolean(n.override?.free_quota_only ?? n.info?.free_quota_only ?? false),
      gp_cost_willingness: Number(
        n.override?.gp_cost_willingness ?? n.info?.gp_cost_willingness ?? 3
      ),
      max_daily_gp: Number(n.override?.max_daily_gp ?? n.info?.max_gp_cost ?? -1),
      secret: drafts[n.node_id]?.secret || '',
      cookie: '',
    }
  }
}

async function loadMyNodes() {
  if (!isLoggedIn.value || !state.user?.telegram_id) return
  loading.value = true
  error.value = ''
  try {
    const res = await getMyNodes()
    controlSupported.value = res.control_supported !== false
    nodes.value = res.nodes || []
    initDrafts(nodes.value)
  } catch {
    // 非节点主或未绑定 D1 时静默不干扰账户页
  } finally {
    loading.value = false
  }
}

async function handleSaveSchedule(node: MyNodeItem) {
  const d = drafts[node.node_id]
  if (!d) return
  savingId.value = node.node_id
  notice.value = ''
  error.value = ''
  try {
    await updateMyNodeOverride({
      node_id: node.node_id,
      paused: d.paused,
      free_quota_only: d.free_quota_only,
      gp_cost_willingness: Math.min(5, Math.max(1, Math.round(Number(d.gp_cost_willingness) || 3))),
      max_daily_gp: Math.max(-1, Math.round(Number(d.max_daily_gp) ?? -1)),
    })
    notice.value = `已更新节点 ${node.node_id} 的服务端调度参数（即刻生效，仅您本人可改）`
    await loadMyNodes()
  } catch (err: any) {
    error.value = err?.message || '保存调度参数失败'
  } finally {
    savingId.value = ''
  }
}

function nodeRequiresSignature(node: MyNodeItem): boolean {
  // 新版节点明确上报 remote_control_require_signature=false 时进入绑定账户免密模式；老节点默认按需要签名兼容
  if (node.info?.remote_control_require_signature === false) return false
  return true
}

async function handleSendRemoteConfig(node: MyNodeItem) {
  const d = drafts[node.node_id]
  if (!d) return
  savingId.value = node.node_id
  notice.value = ''
  error.value = ''
  const requireSig = nodeRequiresSignature(node)
  try {
    const res = await sendMyNodeRemoteConfig(
      requireSig ? d.secret : '',
      {
        node_id: node.node_id,
        paused: d.paused,
        free_quota_only: d.free_quota_only,
        gp_cost_willingness: Math.min(5, Math.max(1, Math.round(Number(d.gp_cost_willingness) || 3))),
        max_gp_cost: Math.max(-1, Math.round(Number(d.max_daily_gp) ?? -1)),
        ...(d.cookie.trim() ? { cookie: d.cookie.trim() } : {}),
      },
      { requireSignature: requireSig }
    )
    d.cookie = ''
    notice.value = requireSig
      ? `节点 ${node.node_id} 已本地验签并热更新成功：${res.message || 'ok'}`
      : `节点 ${node.node_id} 已通过绑定账户热更新成功：${res.message || 'ok'}`
    await loadMyNodes()
  } catch (err: any) {
    error.value = err?.message || '节点远程热更新失败'
  } finally {
    savingId.value = ''
  }
}

function formatNum(v?: number | null) {
  return Number(v ?? 0).toLocaleString('en-US')
}

onMounted(() => {
  loadMyNodes()
})

watch(
  () => state.user?.telegram_id,
  (tgId) => {
    if (tgId) loadMyNodes()
  }
)
</script>

<template>
  <section v-if="nodes.length" class="aah-card my-nodes-card">
    <div class="mn-head">
      <div>
        <div class="mn-title-row">
          <Server :size="18" class="text-emerald" />
          <h2>我的工作节点</h2>
          <span class="aah-badge aah-badge-emerald">
            <ShieldCheck :size="12" />
            <span>仅限本人操控</span>
          </span>
        </div>
        <p class="mn-sub">
          严格按 Telegram 归属权隔离，即使平台管理员也无权修改您的节点参数；开启节点本地 <code>remote_control.secret</code> 后更由节点本体做 HMAC-SHA256 零信任验签。
        </p>
      </div>
      <button type="button" class="aah-btn aah-btn-secondary btn-sm" :disabled="loading" @click="loadMyNodes">
        <RefreshCw :size="14" :class="{ spin: loading }" />
        <span>刷新</span>
      </button>
    </div>

    <div v-if="!controlSupported" class="aah-alert aah-alert-amber mn-msg">
      <AlertCircle :size="16" class="shrink-icon" />
      <span>当前线上 Go 后端仍在运行旧版本，可先查看您的节点在线状态；待新版 Go 后端上线后下方控参按钮将自动生效。</span>
    </div>
    <div v-if="notice" class="aah-alert aah-alert-emerald mn-msg">
      <CheckCircle2 :size="16" class="shrink-icon" />
      <span>{{ notice }}</span>
    </div>
    <div v-if="error" class="aah-alert aah-alert-rose mn-msg">
      <AlertCircle :size="16" class="shrink-icon" />
      <span>{{ error }}</span>
    </div>

    <div class="mn-list">
      <div v-for="node in nodes" :key="node.node_id" class="mn-item">
        <div class="mn-item-top">
          <div class="mn-id-group">
            <code class="mn-id">{{ node.node_id }}</code>
            <span class="aah-badge" :class="node.online ? 'aah-badge-emerald' : 'aah-badge-rose'">
              {{ node.online ? '在线' : '离线' }}
            </span>
            <span v-if="node.info?.remote_control_enabled" class="aah-badge aah-badge-indigo">
              {{ nodeRequiresSignature(node) ? '零信任热更新就绪' : '账户绑定免密热更新' }}
            </span>
            <span v-if="node.note" class="mn-note">{{ node.note }}</span>
          </div>
          <div v-if="node.online && node.info" class="mn-stats aah-mono">
            <span>v{{ node.info.version || '?' }}</span>
            <span>· GP {{ formatNum(node.info.gp_balance) }}</span>
            <span>· 今日已耗 {{ formatNum(node.today_gp) }}</span>
            <span>· {{ getNodeQuotaBadge(node.info).label }}</span>
          </div>
        </div>

        <div class="mn-mode-tabs">
          <button
            type="button"
            class="mn-tab"
            :class="{ active: activeMode[node.node_id] === 'schedule' }"
            @click="activeMode[node.node_id] = 'schedule'"
          >
            <Cpu :size="14" />
            <span>调度层控参（兼容老节点）</span>
          </button>
          <button
            type="button"
            class="mn-tab"
            :class="{ active: activeMode[node.node_id] === 'remote' }"
            @click="activeMode[node.node_id] = 'remote'"
          >
            <KeyRound :size="14" />
            <span>节点本体热更新（{{ nodeRequiresSignature(node) ? '签名模式' : '绑定账户免密' }}）</span>
          </button>
        </div>

        <div v-if="drafts[node.node_id]" class="mn-form">
          <div class="mn-checks">
            <label class="mn-check">
              <input v-model="drafts[node.node_id].paused" type="checkbox" />
              <span>暂停接单（维护期间不分配新任务）</span>
            </label>
            <label class="mn-check">
              <input v-model="drafts[node.node_id].free_quota_only" type="checkbox" />
              <span>仅接免费配额任务（不消耗 GP）</span>
            </label>
          </div>

          <div class="mn-grid">
            <div class="mn-field">
              <label>GP 消费意愿（1 最低 ~ 5 最高）</label>
              <select v-model.number="drafts[node.node_id].gp_cost_willingness" class="aah-input">
                <option :value="1">1 - 极低（尽量最后调度）</option>
                <option :value="2">2 - 较低</option>
                <option :value="3">3 - 默认平衡</option>
                <option :value="4">4 - 较高</option>
                <option :value="5">5 - 极高（优先消耗本节点 GP）</option>
              </select>
            </div>
            <div class="mn-field">
              <label>每日最大 GP 消耗限额（-1 表示不限）</label>
              <input
                v-model.number="drafts[node.node_id].max_daily_gp"
                type="number"
                min="-1"
                step="1000"
                class="aah-input aah-mono"
              />
            </div>
          </div>

          <template v-if="activeMode[node.node_id] === 'remote'">
            <div v-if="nodeRequiresSignature(node)" class="mn-field">
              <label>节点本地 <code>remote_control.secret</code>（仅在浏览器本地算签名，绝不上传；如需免密请在节点配置留空 secret）</label>
              <input
                v-model="drafts[node.node_id].secret"
                type="password"
                class="aah-input aah-mono"
                placeholder="输入您在节点 config.yaml 中设置的 remote_control.secret"
              />
            </div>
            <div v-else class="aah-alert aah-alert-emerald mn-msg" style="margin-bottom: 0;">
              <ShieldCheck :size="15" class="shrink-icon" />
              <span>当前节点已启用<b>绑定账户免密热更新</b>，直接信任您的绑定 TG 身份，无需输入额外密钥。</span>
            </div>
            <div v-if="node.info?.allow_cookie_update" class="mn-field">
              <label>热更新 E-Hentai Cookie（留空则不修改，仅在节点开启 allow_cookie_update 时可用）</label>
              <input
                v-model="drafts[node.node_id].cookie"
                type="password"
                class="aah-input aah-mono"
                placeholder="ipb_member_id=...; ipb_pass_hash=...; igneous=..."
              />
            </div>
          </template>

          <div class="mn-actions">
            <button
              v-if="activeMode[node.node_id] === 'schedule'"
              type="button"
              class="aah-btn aah-btn-primary btn-sm"
              :disabled="savingId === node.node_id"
              @click="handleSaveSchedule(node)"
            >
              <Loader2 v-if="savingId === node.node_id" :size="14" class="spin" />
              <Save v-else :size="14" />
              <span>保存服务端调度参数</span>
            </button>
            <button
              v-else
              type="button"
              class="aah-btn aah-btn-primary btn-sm"
              :disabled="savingId === node.node_id || !node.online"
              @click="handleSendRemoteConfig(node)"
            >
              <Loader2 v-if="savingId === node.node_id" :size="14" class="spin" />
              <Send v-else :size="14" />
              <span>
                {{
                  !node.online
                    ? '节点当前离线'
                    : nodeRequiresSignature(node)
                      ? '本地签名并热更新节点'
                      : '一键热更新节点'
                }}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.my-nodes-card {
  margin-top: 20px;
  padding: 22px;
}

.mn-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.mn-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.mn-title-row h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  color: var(--aah-text);
}

.mn-sub {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--aah-text-muted);
  line-height: 1.5;
}

.mn-msg {
  margin-bottom: 12px;
}

.mn-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.mn-item {
  padding: 16px;
  border-radius: 14px;
  background: rgba(15, 23, 42, 0.55);
  border: 1px solid rgba(148, 163, 184, 0.14);
}

.mn-item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.mn-id-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.mn-id {
  font-size: 14px;
  font-weight: 700;
  color: #e2e8f0;
}

.mn-note {
  font-size: 13px;
  color: var(--aah-text-muted);
}

.mn-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 12px;
  color: var(--aah-text-secondary);
}

.mn-mode-tabs {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.mn-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 9px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  background: rgba(15, 23, 42, 0.6);
  color: var(--aah-text-muted);
  font-size: 12px;
  cursor: pointer;
}

.mn-tab.active {
  background: rgba(99, 102, 241, 0.18);
  border-color: rgba(99, 102, 241, 0.48);
  color: #e0e7ff;
  font-weight: 600;
}

.mn-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mn-checks {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
}

.mn-check {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  color: var(--aah-text-secondary);
  cursor: pointer;
}

.mn-check input[type='checkbox'] {
  width: 15px;
  height: 15px;
  accent-color: #6366f1;
}

.mn-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}

.mn-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.mn-field label {
  font-size: 12px;
  color: var(--aah-text-muted);
}

.mn-actions {
  display: flex;
  justify-content: flex-end;
}

.btn-sm {
  padding: 7px 12px;
  font-size: 12px;
}

.spin {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
