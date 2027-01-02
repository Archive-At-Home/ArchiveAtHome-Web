<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import {
  AlertCircle,
  BarChart3,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  ExternalLink,
  FileSignature,
  ImagePlus,
  Inbox,
  Info,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Paperclip,
  RefreshCw,
  Reply,
  Save,
  Search,
  Send,
  Server,
  Shield,
  Sparkles,
  Trash2,
  UserCog,
  Users,
} from 'lucide-vue-next'
import SiteFooter from './SiteFooter.vue'
import {
  type AdminHealthResponse,
  type AdminUserStats,
  type DefenseMode,
  type DefenseModeState,
  type MailMessageRecord,
  type NodeBindingItem,
  type NodeNotificationRecordItem,
  type NodeSignResult,
  type NotifyNodesResultItem,
  type PartnerBotItem,
  type RedeemCodeItem,
  type SiteRoleItem,
  type SponsorItem,
  type UserProfile,
  getNodeQuotaBadge,
  useAuthStore,
} from '../lib/api'

const {
  state,
  isLoggedIn,
  isSiteAdmin,
  isRootTgAdmin,
  isPrivilegedUser,
  canViewMonitor,
  initAuthFromStorage,
  adminLogin,
  adminLogout,
  adminGetHealth,
  adminGetUserStats,
  adminGetUser,
  adminSetUserStatus,
  adminSetUserLevel,
  adminSetUserBalance,
  adminGetDefenseMode,
  adminSetDefenseMode,
  adminSignNode,
  adminGetMailConfig,
  adminSendMail,
  adminDeleteMail,
  adminGetRoles,
  adminSaveRole,
  adminDeleteRole,
  adminGetSponsors,
  adminGrantSponsor,
  adminGenRedeemCode,
  adminSweepSponsors,
  adminRevokeSponsor,
  adminDeleteRedeemCode,
  adminGetPartnerBots,
  adminSavePartnerBot,
  adminDeletePartnerBot,
  adminGetNodeBindings,
  adminSuggestNodeId,
  adminSaveNodeBinding,
  adminDeleteNodeBinding,
  adminGetNodeNotifications,
  adminNotifyNodes,
} = useAuthStore()

// Workspace active tab
const activeTab = ref<'overview' | 'users' | 'ecosystem' | 'bots' | 'sign' | 'mail'>('overview')
const ecoSubTab = ref<'roles' | 'sponsors'>('roles')

// Roles (D1 + env root)
const loadingEco = ref(false)
const rootAdminTgIds = ref<string[]>([])
const rootAdminEmails = ref<string[]>([])
const envPrivilegedIds = ref<string[]>([])
const siteRoles = ref<SiteRoleItem[]>([])
const newRoleIdentifier = ref('')
const newRoleKind = ref<'privileged' | 'admin'>('privileged')
const newRoleNote = ref('')
const savingRole = ref(false)

// Sponsors & redeem codes
const sponsorList = ref<SponsorItem[]>([])
const redeemCodes = ref<RedeemCodeItem[]>([])
const grantUserId = ref('')
const grantLevel = ref(4)
const grantDays = ref(30)
const grantNote = ref('')
const grantingSponsor = ref(false)
const sweepingSponsors = ref(false)
const genCodeLevel = ref(4)
const genCodeDays = ref(30)
const genCodeMaxUses = ref(1)
const genCodeNote = ref('')
const generatingCode = ref(false)

// Partner Bots (CF 固定超管专属)
const partnerBots = ref<PartnerBotItem[]>([])
const partnerBackendJson = ref('[]')
const loadingPartnerBots = ref(false)
const botClientId = ref('')
const botUsername = ref('')
const botDisplayName = ref('')
const botTier = ref<'verified' | 'partner'>('verified')
const botGpMultiplier = ref(1.0)
const botQuotaMultiplier = ref(2.0)
const botPreferNodeId = ref('')
const botAllowPreviewCheck = ref(true)
const botAllowOAuthHandoff = ref(true)
const botEnabled = ref(true)
const botNote = ref('')
const savingBot = ref(false)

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
const savingBalance = ref(false)

// Defense mode (off / conservative / aggressive)
const defenseState = ref<DefenseModeState>({ mode: 'off', updated_by: null, updated_at: null })
const loadingDefense = ref(false)
const savingDefense = ref(false)

// Node ED25519 Signing & TG Bindings
const signNodeIdInput = ref('')
const signOwnerTgId = ref('')
const signNodeNote = ref('')
const signAutoPrivilege = ref(true)
const signQueueForBot = ref(true)
const signClaimLink = ref('')
const signMode = ref<'server' | 'local'>('server')
const localPrivKey = ref('')
const signingNode = ref(false)
const signResult = ref<NodeSignResult | null>(null)
const copiedTag = ref('')
const generatedKeypair = ref<{ publicKey: string; privateKey: string } | null>(null)
const generatingKeypair = ref(false)

// Node bindings registry (shared D1 with @ArchiveAtHome_Loginbot)
const nodeBindings = ref<NodeBindingItem[]>([])
const loadingBindings = ref(false)
const quickBindNodeId = ref('')
const quickBindOwner = ref('')
const quickBindNote = ref('')
const savingBinding = ref(false)
const nodeBindingMap = computed(() => {
  const m = new Map<string, NodeBindingItem>()
  for (const b of nodeBindings.value) m.set(b.node_id, b)
  return m
})

// Node owner notifications via @ArchiveAtHome_Loginbot (CF Root Admin only)
const LATEST_NODE_VERSION = 'v0.8.5'
const notifyPanelRef = ref<HTMLElement | null>(null)
const selectedNotifyNodes = ref<string[]>([])
const notifyTitle = ref('🚀 节点版本升级提醒')
const notifyMessage = ref('')
const notifyIncludeRelease = ref(true)
const sendingNotify = ref(false)
const notifyResults = ref<NotifyNodesResultItem[]>([])
const notifyHistory = ref<NodeNotificationRecordItem[]>([])
const loadingNotifyHistory = ref(false)
const notifyBotConnected = ref<boolean | null>(null)

const notifiableNodes = computed(() => {
  const onlineMap = health.value?.nodes || {}
  const list = nodeBindings.value.map((b) => {
    const live = onlineMap[b.node_id]
    return {
      node_id: b.node_id,
      note: b.note || b.owner_name || (b.owner_username ? `@${b.owner_username}` : `TG ${b.owner_tg_id}`),
      owner_tg_id: b.owner_tg_id,
      owner_username: b.owner_username,
      online: Boolean(live),
      version: live?.version || '',
    }
  })
  return list.sort((a, b) => {
    if (a.online !== b.online) return a.online ? -1 : 1
    return a.node_id.localeCompare(b.node_id)
  })
})

function normalizeVer(v?: string | null) {
  return String(v || '').trim().replace(/^v/i, '')
}

function isOutdatedVersion(v?: string | null) {
  const cur = normalizeVer(v)
  if (!cur) return false
  return cur !== normalizeVer(LATEST_NODE_VERSION)
}

function toggleNotifyNode(nodeId: string) {
  const idx = selectedNotifyNodes.value.indexOf(nodeId)
  if (idx >= 0) {
    selectedNotifyNodes.value.splice(idx, 1)
  } else {
    selectedNotifyNodes.value.push(nodeId)
  }
}

function selectAllOnlineBoundNodes() {
  selectedNotifyNodes.value = notifiableNodes.value
    .filter((n) => n.online)
    .map((n) => n.node_id)
}

function selectAllBoundNodes() {
  selectedNotifyNodes.value = notifiableNodes.value.map((n) => n.node_id)
}

function selectOutdatedOnlineNodes() {
  selectedNotifyNodes.value = notifiableNodes.value
    .filter((n) => n.online && isOutdatedVersion(n.version))
    .map((n) => n.node_id)
}

function clearNotifySelection() {
  selectedNotifyNodes.value = []
}

function applyNotifyTemplate(kind: 'upgrade' | 'check' | 'maintenance') {
  if (kind === 'upgrade') {
    notifyTitle.value = `🚀 节点新版本 ${LATEST_NODE_VERSION} 升级提醒`
    notifyMessage.value =
      `Archive-At-Home 节点程序已发布 ${LATEST_NODE_VERSION}，新增节点主网页远程调参、GDATA 故障转移以及多架构官方 Docker 镜像支持。\n\n` +
      `• Docker 用户：拉取 1235789gzy1/archive-at-home-node:latest（Docker Hub）或 ghcr.io/archive-at-home/archive-at-home/node:latest（GHCR）并重启容器即可升级；\n` +
      `• 二进制用户：点击下方按钮前往 GitHub Release 下载对应平台最新版本替换即可。\n\n` +
      `感谢您长期贡献节点算力与带宽！`
    notifyIncludeRelease.value = true
  } else if (kind === 'check') {
    notifyTitle.value = '⚠️ 节点状态检查提醒'
    notifyMessage.value =
      `检测到您的节点当前状态异常（可能出现离线、Cookie 失效或配额耗尽），方便时请查看节点运行日志或在官网账户中心检查节点状态，如有需要协助请随时联系管理员。`
    notifyIncludeRelease.value = false
  } else {
    notifyTitle.value = '🔧 平台运维通知'
    notifyMessage.value =
      `Archive-At-Home 平台即将进行例行维护升级，期间节点可能会出现短暂重连，无需手动干预，恢复后将自动重连。感谢理解与支持！`
    notifyIncludeRelease.value = false
  }
}

async function quickNotifySingleNode(nodeId: string) {
  if (!selectedNotifyNodes.value.includes(nodeId)) {
    selectedNotifyNodes.value = [nodeId]
  }
  await nextTick()
  notifyPanelRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

async function loadNodeNotifications() {
  if (!isRootTgAdmin.value) return
  loadingNotifyHistory.value = true
  try {
    const res = await adminGetNodeNotifications()
    notifyBotConnected.value = res.bot_connected
    notifyHistory.value = res.notifications || []
  } catch {
    // ignore
  } finally {
    loadingNotifyHistory.value = false
  }
}

async function handleSendNodeNotifications() {
  adminError.value = ''
  adminNotice.value = ''
  notifyResults.value = []

  if (!selectedNotifyNodes.value.length) {
    adminError.value = '请先勾选至少一个已绑定节点'
    return
  }
  if (!notifyMessage.value.trim()) {
    adminError.value = '请填写要发送给节点主的消息内容'
    return
  }

  sendingNotify.value = true
  try {
    const res = await adminNotifyNodes({
      node_ids: selectedNotifyNodes.value,
      title: notifyTitle.value.trim() || undefined,
      message: notifyMessage.value.trim(),
      include_release_btn: notifyIncludeRelease.value,
    })
    notifyResults.value = res.results || []
    const parts: string[] = []
    if (res.sent > 0) parts.push(`已实时送达 ${res.sent} 台`)
    if (res.pending > 0) parts.push(`挂起待发 ${res.pending} 台（对方启用登录 Bot 后立即送达）`)
    if (res.unbound > 0) parts.push(`未绑定 ${res.unbound} 台`)
    if (res.failed > 0) parts.push(`发送失败 ${res.failed} 台`)
    adminNotice.value = `通过 @ArchiveAtHome_Loginbot 发送完成：${parts.join('，') || '无目标'}`
    await loadNodeNotifications()
  } catch (err: any) {
    adminError.value = err?.message || '通过登录 Bot 发送通知失败'
  } finally {
    sendingNotify.value = false
  }
}

// Mail center
const WEBMAIL_STORAGE_KEY = 'aah_admin_webmail_url'
const mailSubTab = ref<'inbox' | 'compose' | 'outbox'>('inbox')
const mailFrom = ref('')
const mailSendEnabled = ref(false)
const mailDbEnabled = ref(false)
const loadingMail = ref(false)
const inboxList = ref<MailMessageRecord[]>([])
const outboxList = ref<MailMessageRecord[]>([])
const expandedMailId = ref('')
const previewImage = ref<{ url: string; name: string } | null>(null)
const webmailUrl = ref('')
const editingWebmail = ref(false)
const webmailInput = ref('')
const mailTo = ref('')
const mailReplyTo = ref('')
const mailSubject = ref('')
const mailEditorRef = ref<HTMLDivElement | null>(null)
const pendingEditorText = ref('')
const sendingMail = ref(false)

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

function formatNumber(n?: number | null) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '0'
  return Number(n).toLocaleString('en-US')
}

function formatDate(iso?: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('zh-CN')
}

async function copyValue(tag: string, text: string) {
  try {
    await navigator.clipboard.writeText(text)
    copiedTag.value = tag
    window.setTimeout(() => {
      if (copiedTag.value === tag) copiedTag.value = ''
    }, 1800)
  } catch {
    adminError.value = '复制失败，请手动选中复制'
  }
}

// ── Nodes & Users ──

async function refreshHealth() {
  if (!canViewMonitor.value) return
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

async function handleQuickStatus(nextStatus: 'active' | 'banned') {
  if (!targetProfile.value) return
  editStatus.value = nextStatus
  await handleUpdateStatus()
}

async function handleForceDowngradeLite() {
  if (!targetProfile.value) return
  editLevel.value = -1
  await handleUpdateLevel()
}

// Defense mode & user breakdown stats
const userStats = ref<AdminUserStats | null>(null)
const userStatsDays = ref<7 | 14 | 30>(14)
const loadingUserStats = ref(false)

async function loadUserStats(days: 7 | 14 | 30 = userStatsDays.value) {
  if (!isSiteAdmin.value) return
  userStatsDays.value = days
  loadingUserStats.value = true
  try {
    userStats.value = await adminGetUserStats(days)
  } catch {
    // ignore
  } finally {
    loadingUserStats.value = false
  }
}

const maxDailyUserMetric = computed(() => {
  const list = userStats.value?.daily || []
  let maxVal = 1
  for (const d of list) {
    maxVal = Math.max(maxVal, d.total, d.bound_new)
  }
  return maxVal
})

function userBarPct(val: number): string {
  if (!val || val <= 0) return '0%'
  const pct = Math.round((val / maxDailyUserMetric.value) * 100)
  return `${Math.max(6, Math.min(100, pct))}%`
}

function pctOfUsers(n: number): string {
  const total = userStats.value?.total_users || 0
  if (!total) return '0%'
  return `${((n / total) * 100).toFixed(1)}%`
}

async function loadDefenseMode() {
  if (!isSiteAdmin.value) return
  loadingDefense.value = true
  try {
    defenseState.value = await adminGetDefenseMode()
  } catch {
    // ignore if backend not configured
  } finally {
    loadingDefense.value = false
  }
}

async function handleSwitchDefenseMode(nextMode: DefenseMode) {
  if (nextMode === 'aggressive') {
    const confirmed = window.confirm(
      '⚠️ 确定要开启【激进防御模式】吗？\n\n' +
        '• 将立即把所有非豁免账户永久降级为 Lv.-1（1 日配额），不可自动恢复！\n' +
        '• 频道助推用户、节点提供者及以上权限组不受影响（自动豁免）。'
    )
    if (!confirmed) return
  }
  savingDefense.value = true
  adminError.value = ''
  adminNotice.value = ''
  try {
    const res = await adminSetDefenseMode(nextMode)
    defenseState.value = {
      mode: res.mode,
      updated_by: res.updated_by,
      updated_at: res.updated_at,
    }
    if (nextMode === 'off') {
      adminNotice.value = '防御模式已关闭，平台已恢复正常配额策略。'
    } else if (nextMode === 'conservative') {
      adminNotice.value = '已开启【保守防御模式】：当月新注册账号自动压至 Lv.-1（1 日配额），次月自动恢复（助推与节点提供者及以上豁免）。'
    } else {
      adminNotice.value = `已开启【激进防御模式】：已将 ${formatNumber(res.downgraded_count)} 个非豁免账户降级为 Lv.-1（不可自动恢复，助推与节点提供者及以上豁免）。`
    }
  } catch (err: any) {
    adminError.value = err?.message || '切换防御模式失败'
  } finally {
    savingDefense.value = false
  }
}

async function handleResetBalance(mode: 'full' | 'zero') {
  if (!targetProfile.value) return
  savingBalance.value = true
  adminError.value = ''
  adminNotice.value = ''
  try {
    const res = await adminSetUserBalance(targetProfile.value.user.id, mode)
    targetProfile.value = {
      ...targetProfile.value,
      balance: res.balance,
    }
    adminNotice.value =
      mode === 'zero'
        ? `已清零用户 ${targetProfile.value.user.id} 的 GP 配额（0）`
        : `已重置并补满用户 ${targetProfile.value.user.id} 的 GP 配额（${formatNumber(res.balance)}）`
  } catch (err: any) {
    adminError.value = err?.message || '重置用户配额失败'
  } finally {
    savingBalance.value = false
  }
}

// ── Node ED25519 Signing (CF Secret + Local Browser WebCrypto Fallback) ──

const PKCS8_PREFIX = new Uint8Array([
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06,
  0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
])

function b64ToBytes(b64: string): Uint8Array {
  const cleaned = b64
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '')
  const bin = atob(cleaned)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

async function signLocallyInBrowser(privB64: string, nodeId: string): Promise<NodeSignResult> {
  const cleanId = nodeId.trim()
  if (!cleanId) throw new Error('请输入 Node ID')
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(cleanId)) {
    throw new Error('Node ID 仅允许 1-64 位英文字母、数字、点(.)、下划线(_)和短横线(-)，不支持空格、冒号或 Emoji')
  }

  const raw = b64ToBytes(privB64)
  let pkcs8: Uint8Array
  if (raw.length === 48 && raw[0] === 0x30 && raw[1] === 0x2e) {
    pkcs8 = raw
  } else if (raw.length === 64 || raw.length === 32) {
    pkcs8 = new Uint8Array(PKCS8_PREFIX.length + 32)
    pkcs8.set(PKCS8_PREFIX, 0)
    pkcs8.set(raw.slice(0, 32), PKCS8_PREFIX.length)
  } else {
    throw new Error(`无效私钥长度 (${raw.length} 字节)，支持 Go 64 字节私钥、32 字节种子或 48 字节 PKCS#8`)
  }

  const key = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'Ed25519' }, false, ['sign'])
  const sig = new Uint8Array(
    await crypto.subtle.sign('Ed25519', key, new TextEncoder().encode(cleanId))
  )
  const signature = bytesToB64(sig)
  return {
    node_id: cleanId,
    signature,
    auth_token: `${cleanId}:${signature}`,
    config_yaml: `node:\n  id: "${cleanId}"\n  signature: "${signature}"`,
  }
}

async function loadNodeBindings() {
  if (!canViewMonitor.value) return
  loadingBindings.value = true
  try {
    const res = await adminGetNodeBindings()
    nodeBindings.value = res.nodes || []
  } catch {
    // ignore if D1 not configured
  } finally {
    loadingBindings.value = false
  }
}

async function handleSignNode() {
  adminError.value = ''
  adminNotice.value = ''
  signResult.value = null
  signClaimLink.value = ''

  const ownerInput = signOwnerTgId.value.trim()
  let targetNodeId = signNodeIdInput.value.trim()
  let resolvedOwnerTgId = ownerInput
  let resolvedOwnerUsername: string | null = null
  let resolvedOwnerName: string | null = null

  if (!targetNodeId && !ownerInput) {
    adminError.value = '请填写 Node ID，或填写节点主 TG ID（留空 Node ID 将自动生成）'
    return
  }

  signingNode.value = true
  try {
    if (!targetNodeId && ownerInput) {
      const suggestion = await adminSuggestNodeId(ownerInput)
      targetNodeId = suggestion.node_id
      signNodeIdInput.value = targetNodeId
      resolvedOwnerTgId = suggestion.owner_tg_id
      resolvedOwnerUsername = suggestion.owner_username
      resolvedOwnerName = suggestion.owner_name
    }

    if (signMode.value === 'server') {
      signResult.value = await adminSignNode(targetNodeId)
    } else {
      if (!localPrivKey.value.trim()) {
        throw new Error('请粘贴 ED25519 私钥（仅在本地浏览器内存计算，绝不上传）')
      }
      signResult.value = await signLocallyInBrowser(localPrivKey.value, targetNodeId)
    }

    const modeLabel = signMode.value === 'server' ? 'Cloudflare 服务端私钥' : '本地浏览器离线'
    if (ownerInput && signResult.value) {
      const bindRes = await adminSaveNodeBinding({
        node_id: signResult.value.node_id,
        owner_tg_id: resolvedOwnerTgId,
        owner_username: resolvedOwnerUsername,
        owner_name: resolvedOwnerName,
        note: signNodeNote.value.trim() || undefined,
        auto_privilege: signAutoPrivilege.value,
        queue_for_bot: signQueueForBot.value,
        pending_signature: signQueueForBot.value ? signResult.value.signature : undefined,
        pending_auth_token: signQueueForBot.value ? signResult.value.auth_token : undefined,
        pending_config_yaml: signQueueForBot.value ? signResult.value.config_yaml : undefined,
      })
      if (signQueueForBot.value) {
        signClaimLink.value = bindRes.claim_link
      }
      const privMsg =
        bindRes.privilege === 'promoted'
          ? '，并已自动提权为特权成员'
          : bindRes.privilege === 'already_admin'
            ? '（已是管理员）'
            : ''
      const queueMsg = signQueueForBot.value ? '，已挂起待 @ArchiveAtHome_Loginbot 自动投递' : ''
      adminNotice.value = `已通过${modeLabel}为 ${signResult.value.node_id} 签发并绑定 TG ${bindRes.node.owner_tg_id}${privMsg}${queueMsg}`
      await Promise.all([loadNodeBindings(), loadEcosystemData()])
    } else {
      adminNotice.value = `已通过${modeLabel}为 ${signResult.value.node_id} 生成签名`
    }
  } catch (err: any) {
    if (err?.code === 'NODE_PRIVATE_KEY_NOT_CONFIGURED' || err?.status === 503 || err?.status === 404) {
      signMode.value = 'local'
      adminError.value =
        'Cloudflare 后台尚未配置 NODE_PRIVATE_KEY，已自动为你切换到「本地浏览器离线签名」模式。'
    } else {
      adminError.value = err?.message || '生成节点签名失败'
    }
  } finally {
    signingNode.value = false
  }
}

async function handleQuickBindNode() {
  adminError.value = ''
  adminNotice.value = ''
  if (!quickBindNodeId.value.trim() || !quickBindOwner.value.trim()) return
  savingBinding.value = true
  try {
    const res = await adminSaveNodeBinding({
      node_id: quickBindNodeId.value.trim(),
      owner_tg_id: quickBindOwner.value.trim(),
      note: quickBindNote.value.trim() || undefined,
      auto_privilege: true,
      queue_for_bot: false,
    })
    adminNotice.value = `已将已有节点 ${res.node.node_id} 绑定至 TG ${res.node.owner_tg_id}${res.privilege === 'promoted' ? '，并自动提权为特权成员' : ''}`
    quickBindNodeId.value = ''
    quickBindOwner.value = ''
    quickBindNote.value = ''
    await Promise.all([loadNodeBindings(), loadEcosystemData()])
  } catch (err: any) {
    adminError.value = err?.message || '绑定节点失败'
  } finally {
    savingBinding.value = false
  }
}

async function handleUnbindNode(nodeId: string, revokePrivilege: boolean) {
  adminError.value = ''
  adminNotice.value = ''
  try {
    const res = await adminDeleteNodeBinding(nodeId, revokePrivilege)
    adminNotice.value = `已解绑节点 ${nodeId}${res.revoked_privilege ? '，并同步收回特权成员权限' : ''}`
    await Promise.all([loadNodeBindings(), loadEcosystemData()])
  } catch (err: any) {
    adminError.value = err?.message || '解绑失败'
  }
}

async function handleGenerateKeypair() {
  generatingKeypair.value = true
  adminError.value = ''
  try {
    const kp = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair
    const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey))
    const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))
    const seed = pkcs8.slice(pkcs8.length - 32)
    // Go standard 64-byte ed25519.PrivateKey = seed (32) || pubkey (32)
    const go64 = new Uint8Array(64)
    go64.set(seed, 0)
    go64.set(rawPub, 32)
    generatedKeypair.value = {
      publicKey: bytesToB64(rawPub),
      privateKey: bytesToB64(go64),
    }
  } catch (err: any) {
    adminError.value = err?.message || '当前浏览器不支持原生 Ed25519 密钥生成'
  } finally {
    generatingKeypair.value = false
  }
}

function setEditorPlainText(text: string) {
  pendingEditorText.value = text
  nextTick(() => {
    if (mailEditorRef.value) {
      mailEditorRef.value.innerText = text
      pendingEditorText.value = ''
    }
  })
}

function sendSignedNodeByEmail() {
  if (!signResult.value) return
  mailSubject.value = `[Archive-At-Home] 您的工作节点认证配置 (${signResult.value.node_id})`
  const body =
    `您好，感谢您为 Archive-At-Home 贡献工作节点！\n\n` +
    `以下是为您分配的节点认证信息，请填入 node/config.yaml：\n\n` +
    `server:\n  url: "wss://api.archive-at-home.org/ws"\n\n` +
    `${signResult.value.config_yaml}\n\n` +
    `完整部署指南：https://archive-at-home.org/docs/guide/node\n` +
    `如有问题欢迎随时回复邮件或在 Telegram 频道联系我们。\n`
  activeTab.value = 'mail'
  mailSubTab.value = 'compose'
  setEditorPlainText(body)
}

// ── Mail Center ──

function formatUnixTime(sec: number) {
  if (!sec) return '—'
  return new Date(sec * 1000).toLocaleString('zh-CN')
}

function extractEmailAddr(raw: string): string {
  const m = raw.match(/<([^>\s]+@[^>\s]+)>/)
  if (m) return m[1]
  const m2 = raw.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)
  return m2 ? m2[0] : raw.trim()
}

function startReplyToMail(item: MailMessageRecord) {
  mailTo.value = extractEmailAddr(item.from_addr)
  mailSubject.value = /^re:/i.test(item.subject) ? item.subject : `Re: ${item.subject}`
  mailSubTab.value = 'compose'
  setEditorPlainText('')
  nextTick(() => {
    mailEditorRef.value?.focus()
  })
}

async function handleDeleteMail(id: string) {
  try {
    await adminDeleteMail(id)
    inboxList.value = inboxList.value.filter((x) => x.id !== id)
    outboxList.value = outboxList.value.filter((x) => x.id !== id)
    adminNotice.value = '已删除该条邮件记录'
  } catch (err: any) {
    adminError.value = err?.message || '删除失败'
  }
}

async function handleEditorPaste(e: ClipboardEvent) {
  const items = Array.from(e.clipboardData?.items || [])
  const imgItem = items.find((i) => i.type.startsWith('image/'))
  if (!imgItem) return
  e.preventDefault()

  const blob = imgItem.getAsFile()
  if (!blob) return
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })

  const img = document.createElement('img')
  img.src = dataUrl
  img.alt = '粘贴的图片'
  const sel = window.getSelection()
  if (sel && sel.rangeCount > 0) {
    const range = sel.getRangeAt(0)
    range.deleteContents()
    range.insertNode(img)
    range.setStartAfter(img)
    range.collapse(true)
    sel.removeAllRanges()
    sel.addRange(range)
  } else {
    mailEditorRef.value?.appendChild(img)
  }
}

async function loadMailConfig() {
  loadingMail.value = true
  const savedLocalUrl =
    typeof window !== 'undefined' ? localStorage.getItem(WEBMAIL_STORAGE_KEY) || '' : ''
  if (savedLocalUrl) {
    webmailUrl.value = savedLocalUrl
    webmailInput.value = savedLocalUrl
  }
  try {
    const cfg = await adminGetMailConfig()
    mailFrom.value = cfg.mail_from || ''
    mailSendEnabled.value = Boolean(cfg.send_enabled)
    mailDbEnabled.value = Boolean(cfg.db_enabled)
    inboxList.value = cfg.inbox || []
    outboxList.value = cfg.outbox || []
    if (cfg.webmail_url) {
      webmailUrl.value = cfg.webmail_url
      if (!webmailInput.value) webmailInput.value = cfg.webmail_url
    }
  } catch {
    // local dev without CF Functions
  } finally {
    loadingMail.value = false
  }
}

function saveWebmailUrl() {
  const trimmed = webmailInput.value.trim()
  webmailUrl.value = trimmed
  editingWebmail.value = false
  if (typeof window !== 'undefined') {
    if (trimmed) {
      localStorage.setItem(WEBMAIL_STORAGE_KEY, trimmed)
    } else {
      localStorage.removeItem(WEBMAIL_STORAGE_KEY)
    }
  }
  adminNotice.value = trimmed ? '收件箱网址已保存' : '已清除本地自定义收件箱网址'
}

async function handleSendMail() {
  adminError.value = ''
  adminNotice.value = ''
  const editorEl = mailEditorRef.value
  const html = (editorEl?.innerHTML || '').trim()
  const text = (editorEl?.innerText || '').trim()
  const hasImg = Boolean(editorEl?.querySelector('img'))

  if (!mailTo.value.trim() || !mailSubject.value.trim() || (!text && !hasImg)) {
    adminError.value = '请完整填写收件人、主题与正文（或粘贴图片）'
    return
  }
  sendingMail.value = true
  try {
    const res = await adminSendMail({
      to: mailTo.value.trim(),
      subject: mailSubject.value.trim(),
      text: text || undefined,
      html: hasImg || html.includes('<') ? html : undefined,
      reply_to: mailReplyTo.value.trim() || undefined,
    })
    adminNotice.value = `✅ 邮件已成功发送至 ${res.to.join(', ')}${res.id ? ` (ID: ${res.id})` : ''}`
    mailSubject.value = ''
    if (editorEl) editorEl.innerHTML = ''
    await loadMailConfig()
  } catch (err: any) {
    adminError.value = err?.message || '发送邮件失败'
    await loadMailConfig()
  } finally {
    sendingMail.value = false
  }
}

watch(mailSubTab, (tab) => {
  if (tab === 'compose' && pendingEditorText.value) {
    setEditorPlainText(pendingEditorText.value)
  }
})

async function loadEcosystemData() {
  if (!isSiteAdmin.value) return
  loadingEco.value = true
  try {
    const [r, s] = await Promise.all([
      adminGetRoles(),
      adminGetSponsors(),
    ])
    rootAdminTgIds.value = r.root_admin_tg_ids || []
    rootAdminEmails.value = r.root_admin_emails || []
    envPrivilegedIds.value = r.env_privileged_ids || []
    siteRoles.value = r.roles || []
    sponsorList.value = s.sponsors || []
    redeemCodes.value = s.redeem_codes || []
  } catch (err: any) {
    adminError.value = err?.message || '读取生态与权限数据失败'
  } finally {
    loadingEco.value = false
  }
}

async function loadPartnerBots() {
  if (!isRootTgAdmin.value) return
  loadingPartnerBots.value = true
  try {
    const b = await adminGetPartnerBots()
    partnerBots.value = b.bots || []
    partnerBackendJson.value = b.backend_json || '[]'
  } catch (err: any) {
    adminError.value = err?.message || '读取官方认证 Bot 列表失败'
  } finally {
    loadingPartnerBots.value = false
  }
}

function resetPartnerBotForm() {
  botClientId.value = ''
  botUsername.value = ''
  botDisplayName.value = ''
  botTier.value = 'verified'
  botGpMultiplier.value = 1.0
  botQuotaMultiplier.value = 2.0
  botPreferNodeId.value = ''
  botAllowPreviewCheck.value = true
  botAllowOAuthHandoff.value = true
  botEnabled.value = true
  botNote.value = ''
}

function editPartnerBot(bot: PartnerBotItem) {
  botClientId.value = bot.client_id
  botUsername.value = bot.bot_username
  botDisplayName.value = bot.display_name || ''
  botTier.value = bot.tier === 'partner' ? 'partner' : 'verified'
  botGpMultiplier.value = Number(bot.gp_multiplier ?? 1)
  botQuotaMultiplier.value = Number(bot.quota_multiplier ?? 2)
  botPreferNodeId.value = bot.prefer_node_id || ''
  botAllowPreviewCheck.value = Number(bot.allow_preview_check) === 1
  botAllowOAuthHandoff.value = Number(bot.allow_oauth_handoff) === 1
  botEnabled.value = Number(bot.enabled) === 1
  botNote.value = bot.note || ''
}

function buildPartnerGuideSnippet(bot: PartnerBotItem): string {
  const apiBase = state.apiBase || 'https://api.archive-at-home.org'
  return [
    `# Archive-At-Home 官方认证第三方 Bot 接入凭据`,
    `展示名称: ${bot.display_name || bot.bot_username} (@${bot.bot_username})`,
    `API Base: ${apiBase}`,
    `X-Client: ${bot.client_id}`,
    `X-Client-Secret: ${bot.client_secret}`,
    `GP 扣费倍率: ${bot.gp_multiplier}x | 配额倍率: ${bot.quota_multiplier}x`,
    bot.prefer_node_id ? `优先调度节点: ${bot.prefer_node_id}` : null,
    Number(bot.allow_oauth_handoff) === 1
      ? `Telegram 登录回跳地址: ${apiBase}/auth/telegram/login?redirect_url=${encodeURIComponent(`https://t.me/${bot.bot_username}`)}`
      : null,
    Number(bot.allow_preview_check) === 1
      ? `缓存预检接口: GET ${apiBase}/api/v1/partner/cache-check?gallery_id=<gid>&gallery_key=<token>`
      : null,
  ]
    .filter(Boolean)
    .join('\n')
}

async function handleAddRole() {
  adminError.value = ''
  adminNotice.value = ''
  if (!newRoleIdentifier.value.trim()) return
  savingRole.value = true
  try {
    await adminSaveRole({
      identifier: newRoleIdentifier.value.trim(),
      role: newRoleKind.value,
      note: newRoleNote.value.trim() || undefined,
    })
    adminNotice.value = `已保存角色：${newRoleIdentifier.value.trim()}（与管理 Bot 实时同步）`
    newRoleIdentifier.value = ''
    newRoleNote.value = ''
    await loadEcosystemData()
  } catch (err: any) {
    adminError.value = err?.message || '保存角色失败'
  } finally {
    savingRole.value = false
  }
}

async function handleRemoveRole(identifier: string) {
  adminError.value = ''
  adminNotice.value = ''
  try {
    await adminDeleteRole(identifier)
    adminNotice.value = `已移除角色：${identifier}`
    await loadEcosystemData()
  } catch (err: any) {
    adminError.value = err?.message || '删除角色失败'
  }
}

async function handleGrantSponsor() {
  adminError.value = ''
  adminNotice.value = ''
  if (!grantUserId.value.trim()) return
  grantingSponsor.value = true
  try {
    const res = await adminGrantSponsor({
      user_id: grantUserId.value.trim(),
      level: Number(grantLevel.value),
      duration_days: Number(grantDays.value),
      note: grantNote.value.trim() || undefined,
    })
    adminNotice.value = `已为用户 ${res.sponsor.user_id} 提权至 Lv.${res.sponsor.level}`
    grantUserId.value = ''
    grantNote.value = ''
    await loadEcosystemData()
  } catch (err: any) {
    adminError.value = err?.message || '赞助提权失败'
  } finally {
    grantingSponsor.value = false
  }
}

async function handleSweepSponsors() {
  adminError.value = ''
  adminNotice.value = ''
  sweepingSponsors.value = true
  try {
    const res = await adminSweepSponsors()
    adminNotice.value = `到期巡检完成：检测到 ${res.checked} 条到期，已降级 ${res.downgraded} 条${res.errors.length ? `（失败 ${res.errors.length} 条）` : ''}`
    await loadEcosystemData()
  } catch (err: any) {
    adminError.value = err?.message || '执行到期巡检失败'
  } finally {
    sweepingSponsors.value = false
  }
}

async function handleRevokeSponsor(id: string) {
  adminError.value = ''
  adminNotice.value = ''
  try {
    const res = await adminRevokeSponsor(id)
    adminNotice.value = res.warning ? `记录已撤销（注意：${res.warning}）` : '已撤销赞助并同步调回后端等级'
    await loadEcosystemData()
  } catch (err: any) {
    adminError.value = err?.message || '撤销赞助失败'
  }
}

async function handleGenCode() {
  adminError.value = ''
  adminNotice.value = ''
  generatingCode.value = true
  try {
    const res = await adminGenRedeemCode({
      level: Number(genCodeLevel.value),
      duration_days: Number(genCodeDays.value),
      max_uses: Number(genCodeMaxUses.value),
      note: genCodeNote.value.trim() || undefined,
    })
    adminNotice.value = `已生成赞助兑换码：${res.redeem_code.code}`
    genCodeNote.value = ''
    await loadEcosystemData()
  } catch (err: any) {
    adminError.value = err?.message || '生成兑换码失败'
  } finally {
    generatingCode.value = false
  }
}

async function handleDeleteCode(code: string) {
  try {
    await adminDeleteRedeemCode(code)
    redeemCodes.value = redeemCodes.value.filter((c) => c.code !== code)
  } catch (err: any) {
    adminError.value = err?.message || '删除兑换码失败'
  }
}

async function handleSavePartnerBot() {
  adminError.value = ''
  adminNotice.value = ''
  if (!botClientId.value.trim() || !botUsername.value.trim()) return
  savingBot.value = true
  try {
    const res = await adminSavePartnerBot({
      client_id: botClientId.value.trim(),
      bot_username: botUsername.value.trim(),
      display_name: botDisplayName.value.trim() || undefined,
      tier: botTier.value,
      gp_multiplier: Number(botGpMultiplier.value),
      quota_multiplier: Number(botQuotaMultiplier.value),
      prefer_node_id: botPreferNodeId.value.trim() || undefined,
      allow_preview_check: botAllowPreviewCheck.value,
      allow_oauth_handoff: botAllowOAuthHandoff.value,
      enabled: botEnabled.value,
      note: botNote.value.trim() || undefined,
    })
    adminNotice.value = `✅ 已保存官方认证 Bot @${res.bot.bot_username}（已实时同步至主控 D1、OAuth 回调白名单与官网 /partners 页面）`
    resetPartnerBotForm()
    await loadPartnerBots()
  } catch (err: any) {
    adminError.value = err?.message || '保存认证 Bot 失败'
  } finally {
    savingBot.value = false
  }
}

async function handleTogglePartnerBotEnabled(bot: PartnerBotItem) {
  adminError.value = ''
  adminNotice.value = ''
  const nextEnabled = Number(bot.enabled) !== 1
  try {
    await adminSavePartnerBot({
      client_id: bot.client_id,
      bot_username: bot.bot_username,
      display_name: bot.display_name,
      tier: bot.tier === 'partner' ? 'partner' : 'verified',
      gp_multiplier: bot.gp_multiplier,
      quota_multiplier: bot.quota_multiplier,
      prefer_node_id: bot.prefer_node_id || undefined,
      allow_preview_check: Number(bot.allow_preview_check) === 1,
      allow_oauth_handoff: Number(bot.allow_oauth_handoff) === 1,
      enabled: nextEnabled,
      note: bot.note || undefined,
    })
    adminNotice.value = `已${nextEnabled ? '启用' : '停用'}认证 Bot：${bot.client_id}（60 秒内自动同步至主控）`
    await loadPartnerBots()
  } catch (err: any) {
    adminError.value = err?.message || '切换启用状态失败'
  }
}

async function handleRotateBotSecret(bot: PartnerBotItem) {
  try {
    await adminSavePartnerBot({
      client_id: bot.client_id,
      bot_username: bot.bot_username,
      display_name: bot.display_name,
      tier: bot.tier === 'partner' ? 'partner' : 'verified',
      gp_multiplier: bot.gp_multiplier,
      quota_multiplier: bot.quota_multiplier,
      prefer_node_id: bot.prefer_node_id || undefined,
      allow_preview_check: Number(bot.allow_preview_check) === 1,
      allow_oauth_handoff: Number(bot.allow_oauth_handoff) === 1,
      enabled: Number(bot.enabled) === 1,
      rotate_secret: true,
      note: bot.note || undefined,
    })
    adminNotice.value = `已轮换 ${bot.client_id} 的 X-Client-Secret（已实时同步至主控 D1，请将新 Secret 发给对方开发者）`
    await loadPartnerBots()
  } catch (err: any) {
    adminError.value = err?.message || '轮换 Secret 失败'
  }
}

async function handleDeletePartnerBot(clientId: string) {
  try {
    await adminDeletePartnerBot(clientId)
    adminNotice.value = `已移除认证 Bot：${clientId}`
    await loadPartnerBots()
  } catch (err: any) {
    adminError.value = err?.message || '删除认证 Bot 失败'
  }
}

onMounted(async () => {
  initAuthFromStorage()
  if (isSiteAdmin.value) {
    if (state.serverHasNodePrivateKey === false) signMode.value = 'local'
    await Promise.all([
      refreshHealth(),
      loadNodeBindings(),
      loadMailConfig(),
      loadEcosystemData(),
      loadDefenseMode(),
      loadUserStats(),
      isRootTgAdmin.value ? loadNodeNotifications() : Promise.resolve(),
      isRootTgAdmin.value ? loadPartnerBots() : Promise.resolve(),
    ])
  } else if (canViewMonitor.value) {
    activeTab.value = 'overview'
    await Promise.all([refreshHealth(), loadNodeBindings()])
  }
})

watch([isSiteAdmin, isRootTgAdmin, canViewMonitor], async ([admin, rootAdmin, monitor]) => {
  if (admin) {
    if (state.serverHasNodePrivateKey === false) signMode.value = 'local'
    await Promise.all([
      refreshHealth(),
      loadNodeBindings(),
      loadMailConfig(),
      loadEcosystemData(),
      loadDefenseMode(),
      loadUserStats(),
      rootAdmin ? loadNodeNotifications() : Promise.resolve(),
      rootAdmin ? loadPartnerBots() : Promise.resolve(),
    ])
  } else if (monitor) {
    activeTab.value = 'overview'
    await Promise.all([refreshHealth(), loadNodeBindings()])
  }
})
</script>

<template>
  <div>
    <div class="aah-container-narrow">
      <!-- 权限守卫：仅允许节点拥有者及以上进入 -->
      <template v-if="!canViewMonitor">
        <div class="admin-hero">
          <span class="aah-badge aah-badge-rose">
            <Lock :size="13" />
            <span>访问受限</span>
          </span>
          <h1 class="aah-page-title">访问受限</h1>
          <p class="aah-page-desc">
            当前页面仅限受邀成员访问。
          </p>
        </div>

        <div class="aah-card login-card">
          <div v-if="state.loading" class="gate-loading">
            <Loader2 :size="20" class="spin text-indigo" />
            <span>正在验证账号权限…</span>
          </div>
          <template v-else-if="isLoggedIn">
            <div class="aah-alert aah-alert-rose">
              <AlertCircle :size="17" class="shrink-icon" />
              <span>当前登录账号无权访问此页面。</span>
            </div>
            <a href="/account" class="aah-btn aah-btn-secondary submit-btn">
              <span>返回账户中心</span>
            </a>
          </template>
          <template v-else>
            <p class="token-tip">
              请先前往账户中心完成登录。
            </p>
            <a href="/account" class="aah-btn aah-btn-telegram submit-btn">
              <Send :size="16" />
              <span>前往登录</span>
            </a>
          </template>
        </div>
      </template>

      <!-- 节点拥有者 / 特权用户 / 管理员已登录 -->
      <template v-else>
        <div class="admin-header">
          <div>
            <div class="badge-row">
              <span v-if="isSiteAdmin" class="aah-badge aah-badge-emerald">
                <Shield :size="13" />
                <span>管理员 · TG {{ state.user?.telegram_id }}</span>
              </span>
              <span v-else class="aah-badge aah-badge-sky">
                <Shield :size="13" />
                <span>{{ state.serverRoleTier === 'node_owner' ? '节点拥有者' : '特权用户' }} · 只读监控{{ state.user?.telegram_id ? ` · TG ${state.user.telegram_id}` : '' }}</span>
              </span>
              <span class="aah-badge aah-badge-indigo">{{ connectionModeLabel }}</span>
            </div>
            <h1 class="aah-page-title">{{ isSiteAdmin ? '平台管理后台' : '在线节点状态' }}</h1>
            <p class="aah-page-desc">
              {{
                isSiteAdmin
                  ? '集成节点监控、用户权限管理、ED25519 节点签发与官方域名邮件收发。'
                  : '只读监控视图：可查看在线工作节点实时状态与统计信息，其他管理操作已禁用。'
              }}
            </p>
          </div>

          <div class="header-actions">
            <a href="/stats" class="aah-btn aah-btn-secondary">
              <BarChart3 :size="15" />
              <span>访客统计</span>
            </a>
            <button
              v-if="activeTab === 'overview'"
              type="button"
              class="aah-btn aah-btn-primary"
              :disabled="loadingHealth"
              @click="refreshHealth"
            >
              <RefreshCw :size="15" :class="{ spin: loadingHealth }" />
              <span>刷新节点</span>
            </button>
            <button
              v-if="isSiteAdmin && state.adminToken"
              type="button"
              class="aah-btn aah-btn-danger"
              @click="clearManualToken"
            >
              <LogOut :size="15" />
              <span>清除临时 Token</span>
            </button>
          </div>
        </div>

        <!-- 顶部功能模块切换标签（仅管理员可见；特权用户锁定在只读节点监控） -->
        <div v-if="isSiteAdmin" class="admin-tabs" role="tablist">
          <button
            type="button"
            class="admin-tab"
            :class="{ active: activeTab === 'overview' }"
            @click="activeTab = 'overview'; adminError = ''"
          >
            <Server :size="15" />
            <span>节点监控</span>
          </button>
          <button
            type="button"
            class="admin-tab"
            :class="{ active: activeTab === 'users' }"
            @click="activeTab = 'users'; adminError = ''; loadUserStats(); loadDefenseMode()"
          >
            <Users :size="15" />
            <span>用户与防御</span>
            <span
              v-if="defenseState.mode !== 'off'"
              class="tab-alert-dot"
              :class="defenseState.mode === 'aggressive' ? 'dot-rose' : 'dot-amber'"
              :title="defenseState.mode === 'aggressive' ? '激进防御已开启' : '保守防御已开启'"
            />
          </button>
          <button
            type="button"
            class="admin-tab"
            :class="{ active: activeTab === 'ecosystem' }"
            @click="activeTab = 'ecosystem'; adminError = ''; loadEcosystemData()"
          >
            <Shield :size="15" />
            <span>生态与权限</span>
          </button>
          <button
            v-if="isRootTgAdmin"
            type="button"
            class="admin-tab"
            :class="{ active: activeTab === 'bots' }"
            @click="activeTab = 'bots'; adminError = ''; loadPartnerBots()"
          >
            <Cpu :size="15" />
            <span>官方认证 Bot</span>
          </button>
          <button
            type="button"
            class="admin-tab"
            :class="{ active: activeTab === 'sign' }"
            @click="activeTab = 'sign'; adminError = ''"
          >
            <FileSignature :size="15" />
            <span>节点签名 (ED25519)</span>
          </button>
          <button
            type="button"
            class="admin-tab"
            :class="{ active: activeTab === 'mail' }"
            @click="activeTab = 'mail'; adminError = ''"
          >
            <Mail :size="15" />
            <span>邮件收发</span>
          </button>
        </div>

        <div v-if="adminNotice" class="aah-alert aah-alert-emerald msg-box">
          <CheckCircle2 :size="17" class="shrink-icon" />
          <span>{{ adminNotice }}</span>
        </div>
        <div v-if="adminError" class="aah-alert aah-alert-rose msg-box">
          <AlertCircle :size="17" class="shrink-icon" />
          <span>{{ adminError }}</span>
        </div>

        <!-- ═══════════════════════════════════════════ -->
        <!-- Tab 1: 节点与用户管理                        -->
        <!-- ═══════════════════════════════════════════ -->
        <template v-if="activeTab === 'overview' || !isSiteAdmin">
          <div v-if="tokenNotConfigured && isSiteAdmin" class="aah-alert aah-alert-amber msg-box setup-banner">
            <Info :size="18" class="shrink-icon" />
            <div class="setup-content">
              <strong>尚未检测到 Cloudflare 后端代理中的 <code>ADMIN_TOKEN</code>：</strong>
              <p>
                请前往 Cloudflare Pages 项目 → <strong>Settings → Environment variables</strong>，添加以下变量并重新部署即可实现完全免密直连：
              </p>
              <ul>
                <li><code>ADMIN_TG_IDS</code>（明文）：管理员 Telegram ID 列表，例如 <code>123456789</code>（多人用英文逗号分隔）</li>
                <li><code>PRIVILEGED_TG_IDS</code>（明文，可选）：特权用户白名单（仅可查看访客统计与在线节点状态）</li>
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

          <div v-else-if="tokenNotConfigured && isPrivilegedUser" class="aah-alert aah-alert-amber msg-box">
            <Info :size="18" class="shrink-icon" />
            <span>管理员尚未在服务端配置节点监控代理（<code>ADMIN_TOKEN</code>），暂无法获取在线节点列表。</span>
          </div>

          <form
            v-if="isSiteAdmin && showManualToken"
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
              <div class="kpi-value text-amber aah-mono">{{ health ? formatNumber(totalNodeGp) : '—' }}</div>
            </div>
          </div>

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
              <div
                v-for="node in nodeList"
                :key="node.id"
                class="node-item"
                :class="{ 'node-item-selected': isRootTgAdmin && selectedNotifyNodes.includes(node.id) }"
              >
                <div class="node-top">
                  <span class="node-id aah-mono" :title="node.id">{{ node.id }}</span>
                  <span
                    class="aah-badge node-quota-badge"
                    :class="getNodeQuotaBadge(node).badgeClass"
                  >
                    {{ getNodeQuotaBadge(node).label }}
                  </span>
                </div>
                <div class="node-meta">
                  <div v-if="nodeBindingMap.get(node.id)?.note">
                    <span>归属备注</span>
                    <strong>
                      {{ nodeBindingMap.get(node.id)?.note }}
                      <template v-if="isSiteAdmin && nodeBindingMap.get(node.id)?.owner_tg_id">
                        (TG {{ nodeBindingMap.get(node.id)?.owner_tg_id }})
                      </template>
                    </strong>
                  </div>
                  <div>
                    <span>版本</span>
                    <strong class="aah-mono">
                      {{ node.version || '—' }}
                      <span
                        v-if="isRootTgAdmin && isOutdatedVersion(node.version)"
                        class="outdated-pill"
                        title="低于最新版本"
                      >可升级</span>
                    </strong>
                  </div>
                  <div><span>GP 余额</span><strong class="aah-mono">{{ formatNumber(node.gp_balance) }}</strong></div>
                  <div><span>GP 意愿</span><strong class="aah-mono">{{ node.gp_cost_willingness }} / 5</strong></div>
                  <div><span>最后心跳</span><strong class="aah-mono">{{ formatDate(node.reported_at) }}</strong></div>
                </div>
                <div v-if="isRootTgAdmin" class="node-card-footer">
                  <template v-if="nodeBindingMap.get(node.id)">
                    <label class="node-select-toggle">
                      <input
                        type="checkbox"
                        :checked="selectedNotifyNodes.includes(node.id)"
                        @change="toggleNotifyNode(node.id)"
                      />
                      <span>{{ selectedNotifyNodes.includes(node.id) ? '已选通知' : '勾选通知' }}</span>
                    </label>
                    <button
                      type="button"
                      class="node-notify-btn"
                      @click="quickNotifySingleNode(node.id)"
                    >
                      <Bell :size="13" />
                      <span>发消息</span>
                    </button>
                  </template>
                  <span v-else class="node-unbound-hint">未绑定 TG，暂不可推送</span>
                </div>
              </div>
            </div>
          </section>

          <!-- CF 超级管理员专属：通过 @ArchiveAtHome_Loginbot 向所选节点主推送消息 -->
          <section v-if="isRootTgAdmin" ref="notifyPanelRef" class="aah-card section-card">
            <div class="section-head">
              <div class="section-title">
                <Bell :size="18" class="text-amber" />
                <h2>节点运维通知（联动登录 Bot）</h2>
              </div>
              <div class="badge-row" style="margin: 0;">
                <span class="aah-badge aah-badge-indigo">@ArchiveAtHome_Loginbot</span>
                <span
                  v-if="notifyBotConnected !== null"
                  class="aah-badge"
                  :class="notifyBotConnected ? 'aah-badge-emerald' : 'aah-badge-amber'"
                >
                  {{ notifyBotConnected ? 'Bot 通道已联动' : '未绑定 ACCOUNT_BOT' }}
                </span>
              </div>
            </div>

            <p class="section-desc">
              仅限 Cloudflare 环境变量 <code>ADMIN_TG_IDS</code> 超管使用。勾选下方一个或多个已绑定节点，即可直接经由官方登录 Bot 私信节点拥有者（同一节点主名下多台节点将自动合并为一条消息，对方未启 Bot 时自动挂起待发）。
            </p>

            <div class="notify-toolbar">
              <div class="notify-filter-btns">
                <button type="button" class="aah-btn aah-btn-secondary btn-sm" @click="selectAllOnlineBoundNodes">
                  全选在线已绑定
                </button>
                <button type="button" class="aah-btn aah-btn-secondary btn-sm" @click="selectOutdatedOnlineNodes">
                  筛选旧版本 (&lt; {{ LATEST_NODE_VERSION }})
                </button>
                <button type="button" class="aah-btn aah-btn-secondary btn-sm" @click="selectAllBoundNodes">
                  全选所有已绑定 ({{ notifiableNodes.length }})
                </button>
                <button
                  v-if="selectedNotifyNodes.length"
                  type="button"
                  class="aah-btn aah-btn-secondary btn-sm"
                  @click="clearNotifySelection"
                >
                  清空已选 ({{ selectedNotifyNodes.length }})
                </button>
              </div>
            </div>

            <div v-if="!notifiableNodes.length" class="empty-nodes" style="padding: 20px;">
              <p>暂无已绑定 TG 的节点，请先前往「节点签名 (ED25519)」页为老节点补绑 TG 拥有者。</p>
            </div>

            <div v-else class="notify-chip-grid">
              <button
                v-for="item in notifiableNodes"
                :key="item.node_id"
                type="button"
                class="notify-node-chip"
                :class="{ selected: selectedNotifyNodes.includes(item.node_id) }"
                @click="toggleNotifyNode(item.node_id)"
              >
                <span class="notify-dot" :class="item.online ? 'online' : 'offline'" />
                <span class="notify-chip-id aah-mono">{{ item.node_id }}</span>
                <span class="notify-chip-note">{{ item.note }}</span>
                <span v-if="item.version" class="notify-chip-ver aah-mono">{{ item.version }}</span>
                <span v-else class="notify-chip-ver">离线</span>
              </button>
            </div>

            <div class="notify-templates">
              <span class="notify-tpl-label">快捷模板：</span>
              <button type="button" class="mode-pill active" @click="applyNotifyTemplate('upgrade')">
                🚀 提醒升级 {{ LATEST_NODE_VERSION }}
              </button>
              <button type="button" class="mode-pill" @click="applyNotifyTemplate('check')">
                ⚠️ 节点异常检查
              </button>
              <button type="button" class="mode-pill" @click="applyNotifyTemplate('maintenance')">
                🔧 平台维护预告
              </button>
            </div>

            <form class="mail-form" @submit.prevent="handleSendNodeNotifications">
              <div class="form-field">
                <label>通知标题</label>
                <input
                  v-model="notifyTitle"
                  type="text"
                  class="aah-input"
                  placeholder="例如 🚀 节点新版本 v0.8.0 升级提醒"
                  maxlength="120"
                />
              </div>

              <div class="form-field">
                <label>通知正文（将通过 @ArchiveAtHome_Loginbot 私信节点主）</label>
                <textarea
                  v-model="notifyMessage"
                  rows="5"
                  class="aah-input mail-textarea"
                  placeholder="输入要通知节点拥有者的内容，或点击上方快捷模板一键填充…"
                  maxlength="2000"
                  required
                />
              </div>

              <div class="notify-submit-bar">
                <label class="check-item">
                  <input v-model="notifyIncludeRelease" type="checkbox" />
                  <span>附带「查看节点最新 GitHub Release」快捷按钮</span>
                </label>

                <button
                  type="submit"
                  class="aah-btn aah-btn-primary"
                  :disabled="sendingNotify || !selectedNotifyNodes.length"
                >
                  <Loader2 v-if="sendingNotify" :size="15" class="spin" />
                  <Send v-else :size="15" />
                  <span>发送给已选 {{ selectedNotifyNodes.length }} 个节点</span>
                </button>
              </div>
            </form>

            <div v-if="notifyResults.length" class="notify-results-box">
              <div class="notify-results-title">本次投递结果</div>
              <div v-for="r in notifyResults" :key="r.node_id + '-' + r.status" class="notify-result-row">
                <span
                  class="aah-badge"
                  :class="
                    r.status === 'sent'
                      ? 'aah-badge-emerald'
                      : r.status === 'pending'
                        ? 'aah-badge-amber'
                        : 'aah-badge-rose'
                  "
                >
                  {{
                    r.status === 'sent'
                      ? '已送达'
                      : r.status === 'pending'
                        ? '已挂起待发'
                        : r.status === 'unbound'
                          ? '未绑定'
                          : '失败'
                  }}
                </span>
                <code class="aah-mono">{{ r.node_id }}</code>
                <span v-if="r.owner_label" class="eco-meta">{{ r.owner_label }}</span>
                <span v-if="r.error" class="eco-meta">· {{ r.error }}</span>
              </div>
            </div>

            <div v-if="notifyHistory.length" class="notify-history-box">
              <div class="section-head" style="margin-bottom: 10px;">
                <span class="notify-results-title" style="margin: 0;">最近发送记录（{{ notifyHistory.length }}）</span>
                <button
                  type="button"
                  class="aah-btn aah-btn-secondary btn-sm"
                  :disabled="loadingNotifyHistory"
                  @click="loadNodeNotifications"
                >
                  <RefreshCw :size="12" :class="{ spin: loadingNotifyHistory }" />
                  <span>刷新</span>
                </button>
              </div>
              <div class="mail-list">
                <div v-for="h in notifyHistory.slice(0, 10)" :key="h.id" class="eco-row-item">
                  <div class="eco-row-main">
                    <span
                      class="aah-badge"
                      :class="
                        h.status === 'sent'
                          ? 'aah-badge-emerald'
                          : h.status === 'pending'
                            ? 'aah-badge-amber'
                            : 'aah-badge-rose'
                      "
                    >
                      {{ h.status === 'sent' ? '已送达' : h.status === 'pending' ? '挂起待发' : '失败' }}
                    </span>
                    <strong class="aah-mono">{{ h.node_id }}</strong>
                    <span class="eco-meta aah-mono">TG {{ h.owner_tg_id }}</span>
                    <span class="eco-note">{{ h.title || h.message.slice(0, 40) }}</span>
                    <span class="eco-meta aah-mono">· {{ formatUnixTime(h.created_at) }}</span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </template>

        <!-- ═══════════════════════════════════════════ -->
        <!-- Tab 2: 用户构成、新增增长与平台防御模式      -->
        <!-- ═══════════════════════════════════════════ -->
        <template v-else-if="isSiteAdmin && activeTab === 'users'">
          <!-- 平台防御模式（管理员可用，与登录 Bot 双向实时同步） -->
          <section class="aah-card section-card">
            <div class="section-head">
              <div class="section-title">
                <Shield :size="18" class="text-amber" />
                <h2>平台防御模式</h2>
              </div>
              <span
                class="aah-badge"
                :class="
                  defenseState.mode === 'aggressive'
                    ? 'aah-badge-rose'
                    : defenseState.mode === 'conservative'
                      ? 'aah-badge-amber'
                      : 'aah-badge-emerald'
                "
              >
                {{
                  defenseState.mode === 'aggressive'
                    ? '🔴 激进防御中'
                    : defenseState.mode === 'conservative'
                      ? '🟡 保守防御中'
                      : '🟢 正常模式（未开启）'
                }}
              </span>
            </div>

            <p class="section-desc">
              遭遇异常刷量或节点池告急时可一键启用。<strong>频道助推用户、节点提供者及以上权限组全程自动豁免</strong>，与登录 Bot 管理控制台共享状态实时同步。
              <br />
              • <strong>保守模式</strong>：当月注册的账号配额统一压至 <code>Lv.-1</code>（1 日配额 86,400），<strong>次月自动恢复</strong>；<br />
              • <strong>激进模式</strong>：立即将所有非豁免账户永久降级为 <code>Lv.-1</code>，<strong>不可自动恢复</strong>。
            </p>

            <div class="notify-filter-btns">
              <button
                type="button"
                class="aah-btn btn-sm"
                :class="defenseState.mode === 'off' ? 'aah-btn-primary' : 'aah-btn-secondary'"
                :disabled="savingDefense || defenseState.mode === 'off'"
                @click="handleSwitchDefenseMode('off')"
              >
                <Loader2 v-if="savingDefense" :size="13" class="spin" />
                <span>🟢 关闭防御（正常）</span>
              </button>
              <button
                type="button"
                class="aah-btn btn-sm"
                :class="defenseState.mode === 'conservative' ? 'aah-btn-primary' : 'aah-btn-secondary'"
                :disabled="savingDefense || defenseState.mode === 'conservative'"
                @click="handleSwitchDefenseMode('conservative')"
              >
                <span>🟡 开启保守防御（当月新号 Lv.-1）</span>
              </button>
              <button
                type="button"
                class="aah-btn aah-btn-danger btn-sm"
                :disabled="savingDefense"
                @click="handleSwitchDefenseMode('aggressive')"
              >
                <span>🔴 开启激进防御（全员降 Lv.-1）</span>
              </button>
            </div>
          </section>

          <!-- 全站用户绑定构成与增长看板（仅管理员可见，不含个人隐私信息） -->
          <section v-if="isSiteAdmin" class="aah-card section-card">
            <div class="section-head">
              <div class="section-title">
                <Users :size="18" class="text-sky" />
                <h2>用户账户构成与增长看板</h2>
              </div>
              <div class="ustat-head-actions">
                <div class="ustat-range-group">
                  <button
                    v-for="d in ([7, 14, 30] as const)"
                    :key="d"
                    type="button"
                    class="ustat-range-btn"
                    :class="{ active: userStatsDays === d }"
                    :disabled="loadingUserStats"
                    @click="loadUserStats(d)"
                  >
                    {{ d }}天
                  </button>
                </div>
                <button
                  type="button"
                  class="aah-btn aah-btn-secondary btn-sm"
                  :disabled="loadingUserStats"
                  @click="loadUserStats()"
                >
                  <Loader2 v-if="loadingUserStats" :size="13" class="spin" />
                  <RefreshCw v-else :size="13" />
                  <span>刷新</span>
                </button>
              </div>
            </div>

            <template v-if="userStats">
              <div class="user-stats-grid">
                <div class="ustat-card ustat-total">
                  <div class="ustat-label">总注册用户</div>
                  <div class="ustat-val aah-mono">{{ formatNumber(userStats.total_users) }}</div>
                  <div class="ustat-sub">
                    24h <strong>+{{ formatNumber(userStats.new_24h) }}</strong> · 7天 <strong>+{{ formatNumber(userStats.new_7d) }}</strong>
                    <template v-if="userStats.banned_users > 0"> · 封禁 {{ formatNumber(userStats.banned_users) }}</template>
                  </div>
                </div>
                <div class="ustat-card ustat-tg">
                  <div class="ustat-label">仅 Telegram 用户</div>
                  <div class="ustat-val aah-mono">{{ formatNumber(userStats.tg_only) }}</div>
                  <div class="ustat-sub">
                    占比 {{ pctOfUsers(userStats.tg_only) }} · 含 TG 合计 <strong>{{ formatNumber(userStats.tg_total) }}</strong>
                  </div>
                </div>
                <div class="ustat-card ustat-google">
                  <div class="ustat-label">仅 Google 用户</div>
                  <div class="ustat-val aah-mono">{{ formatNumber(userStats.google_only) }}</div>
                  <div class="ustat-sub">
                    占比 {{ pctOfUsers(userStats.google_only) }} · 含 Google 合计 <strong>{{ formatNumber(userStats.google_total) }}</strong>
                  </div>
                </div>
                <div class="ustat-card ustat-both">
                  <div class="ustat-label">Telegram + Google 双绑</div>
                  <div class="ustat-val aah-mono">{{ formatNumber(userStats.tg_and_google) }}</div>
                  <div class="ustat-sub">
                    占比 {{ pctOfUsers(userStats.tg_and_google) }} · 7天新增双绑 <strong>+{{ formatNumber(userStats.bound_7d) }}</strong>
                  </div>
                </div>
              </div>

              <!-- 每日新增注册 & 双绑转化看板 -->
              <div class="ugrowth-panel">
                <div class="ugrowth-top">
                  <div class="ugrowth-title">
                    <strong>近 {{ userStats.days }} 天新增用户与双绑趋势</strong>
                    <span class="ugrowth-tz">北京时间 · 含老号补绑转化</span>
                  </div>
                  <div class="ugrowth-pills">
                    <span class="ug-pill">
                      总新注册 <strong class="aah-mono">+{{ formatNumber(userStats.period.total) }}</strong>
                    </span>
                    <span class="ug-pill ug-pill-tg">
                      <i class="ug-dot dot-tg" />TG 新注册 <strong class="aah-mono">+{{ formatNumber(userStats.period.tg_new) }}</strong>
                    </span>
                    <span class="ug-pill ug-pill-g">
                      <i class="ug-dot dot-g" />Google 新注册 <strong class="aah-mono">+{{ formatNumber(userStats.period.google_new) }}</strong>
                    </span>
                    <span class="ug-pill ug-pill-bind">
                      <i class="ug-dot dot-bind" />新增双绑 <strong class="aah-mono">+{{ formatNumber(userStats.period.bound_new) }}</strong>
                    </span>
                  </div>
                </div>

                <div class="ugrowth-chart" :class="{ compact: userStats.days >= 30 }">
                  <div
                    v-for="(item, idx) in userStats.daily"
                    :key="item.day"
                    class="ug-col"
                    :title="`${item.day}\n总新注册：${item.total}（TG ${item.tg_new} / Google ${item.google_new}）\n当日新增双绑：${item.bound_new}`"
                  >
                    <div class="ug-val aah-mono">
                      {{ item.total > 0 ? item.total : '' }}
                    </div>
                    <div class="ug-bars">
                      <div class="ug-stack-bar">
                        <div
                          v-if="item.google_new > 0"
                          class="ug-seg seg-g"
                          :style="{ height: userBarPct(item.google_new) }"
                        />
                        <div
                          v-if="item.tg_new > 0"
                          class="ug-seg seg-tg"
                          :style="{ height: userBarPct(item.tg_new) }"
                        />
                      </div>
                      <div class="ug-bind-bar">
                        <div
                          v-if="item.bound_new > 0"
                          class="ug-seg seg-bind"
                          :style="{ height: userBarPct(item.bound_new) }"
                        />
                      </div>
                    </div>
                    <div class="ug-date aah-mono">
                      <template v-if="userStats.days <= 14 || idx % 3 === 0 || idx === userStats.daily.length - 1">
                        {{ item.label }}
                      </template>
                    </div>
                  </div>
                </div>
              </div>
            </template>
            <div v-else class="empty-box">
              {{ loadingUserStats ? '正在统计全站用户构成与增长…' : '暂无用户统计数据' }}
            </div>
          </section>

          <section v-if="isSiteAdmin" class="aah-card section-card">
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
                placeholder="输入用户 ID 或 TG ID（例如 abc123 或 123456789）"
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
                  <span class="aah-badge aah-badge-emerald">余额 {{ formatNumber(targetProfile.balance) }} GP</span>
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
                  <label>用户配额等级</label>
                  <div class="control-row">
                    <select v-model.number="editLevel" class="aah-input">
                      <option :value="-1">Lv.-1 · 基础档（1x · 86,400 容量）</option>
                      <option :value="0">Lv.0 · 标准档（1x · 604,800 容量）</option>
                      <option :value="1">Lv.1 · VIP 2x（2 GP/s · 1,209,600 容量）</option>
                      <option :value="2">Lv.2 · VIP 3x（3 GP/s · 1,814,400 容量）</option>
                      <option :value="3">Lv.3 · VIP 4x（4 GP/s · 2,419,200 容量）</option>
                      <option :value="4">Lv.4 · VIP 5x 满级（5 GP/s · 3,024,000 容量）</option>
                      <option
                        v-if="![-1, 0, 1, 2, 3, 4].includes(editLevel)"
                        :value="editLevel"
                      >
                        Lv.{{ editLevel }} · VIP 5x 封顶（历史等级）
                      </option>
                    </select>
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

              <div class="notify-filter-btns" style="margin-top: 14px;">
                <button
                  type="button"
                  class="aah-btn aah-btn-primary btn-sm"
                  :disabled="savingBalance"
                  @click="handleResetBalance('full')"
                >
                  <Loader2 v-if="savingBalance" :size="13" class="spin" />
                  <RefreshCw v-else :size="13" />
                  <span>重置配额（补满）</span>
                </button>
                <button
                  type="button"
                  class="aah-btn aah-btn-secondary btn-sm"
                  :disabled="savingBalance"
                  @click="handleResetBalance('zero')"
                >
                  <span>清零配额</span>
                </button>
                <button
                  type="button"
                  class="aah-btn aah-btn-secondary btn-sm"
                  :disabled="savingLevel || targetProfile.user.level === -1"
                  @click="handleForceDowngradeLite"
                >
                  <span>⬇️ 强降 Lv.-1（1 日配额）</span>
                </button>
                <button
                  v-if="targetProfile.user.status !== 'banned'"
                  type="button"
                  class="aah-btn aah-btn-danger btn-sm"
                  :disabled="savingStatus"
                  @click="handleQuickStatus('banned')"
                >
                  <span>一键封禁账号</span>
                </button>
                <button
                  v-else
                  type="button"
                  class="aah-btn aah-btn-secondary btn-sm"
                  :disabled="savingStatus"
                  @click="handleQuickStatus('active')"
                >
                  <span>一键解封账号</span>
                </button>
              </div>
            </div>
          </section>
        </template>

        <!-- ═══════════════════════════════════════════ -->
        <!-- Tab 1.5: 生态与权限（与管理 Bot 共享 D1 实时同步） -->
        <!-- ═══════════════════════════════════════════ -->
        <template v-else-if="isSiteAdmin && activeTab === 'ecosystem'">
          <div class="mail-toolbar">
            <div class="mode-pills">
              <button
                type="button"
                class="mode-pill"
                :class="{ active: ecoSubTab === 'roles' }"
                @click="ecoSubTab = 'roles'"
              >
                角色与防失联 ({{ siteRoles.length }})
              </button>
              <button
                type="button"
                class="mode-pill"
                :class="{ active: ecoSubTab === 'sponsors' }"
                @click="ecoSubTab = 'sponsors'"
              >
                赞助与兑换码 ({{ sponsorList.filter((s) => s.status === 'active').length }})
              </button>
            </div>
            <button
              type="button"
              class="aah-btn aah-btn-primary btn-sm"
              :disabled="loadingEco"
              @click="loadEcosystemData"
            >
              <RefreshCw :size="14" :class="{ spin: loadingEco }" />
              <span>刷新</span>
            </button>
          </div>

          <!-- Sub-tab 1: 角色与特权成员 -->
          <section v-if="ecoSubTab === 'roles'" class="aah-card section-card">
            <div class="section-head">
              <div class="section-title">
                <Shield :size="18" class="text-emerald" />
                <h2>管理员与特权成员管理</h2>
              </div>
              <span class="aah-badge aah-badge-emerald">与管理 Bot 实时同步</span>
            </div>

            <div class="aah-alert aah-alert-sky msg-box">
              <Info :size="16" class="shrink-icon" />
              <div>
                <strong>防 TG 失联提示：</strong>除了 Telegram ID 外，这里和 Cloudflare 环境变量 <code>ADMIN_EMAILS</code> 都支持直接填写 <strong>Google 邮箱</strong>。把你的 Google 邮箱加为管理员后，即便 TG 账号异常也能随时用 Google 登录进入本后台！
              </div>
            </div>

            <form class="eco-form" @submit.prevent="handleAddRole">
              <div class="controls-grid">
                <div class="form-field">
                  <label>标识（TG ID / Google 邮箱 / 用户 ID）</label>
                  <input
                    v-model="newRoleIdentifier"
                    type="text"
                    class="aah-input aah-mono"
                    placeholder="例如 123456789 或 you@gmail.com"
                    required
                  />
                </div>
                <div class="form-field">
                  <label>角色级别</label>
                  <select v-model="newRoleKind" class="aah-input">
                    <option value="privileged">特权成员（仅访客统计 + 在线节点）</option>
                    <option value="admin">动态管理员（全部管理功能）</option>
                  </select>
                </div>
                <div class="form-field">
                  <label>备注（选填）</label>
                  <input v-model="newRoleNote" type="text" class="aah-input" placeholder="例如 备用 Google / 节点合作方" />
                </div>
              </div>
              <div>
                <button type="submit" class="aah-btn aah-btn-primary" :disabled="savingRole">
                  <Loader2 v-if="savingRole" :size="14" class="spin" />
                  <Save v-else :size="14" />
                  <span>立即授予（1 秒全站生效）</span>
                </button>
              </div>
            </form>

            <div class="eco-env-box">
              <div class="eco-env-row">
                <span class="eco-env-label">Root 环境变量管理员（不可删）：</span>
                <span v-for="id in rootAdminTgIds" :key="'rtg-' + id" class="aah-badge aah-badge-emerald aah-mono">TG {{ id }}</span>
                <span v-for="em in rootAdminEmails" :key="'rem-' + em" class="aah-badge aah-badge-emerald aah-mono">{{ em }}</span>
                <span v-if="!rootAdminTgIds.length && !rootAdminEmails.length" class="aah-badge">未配置</span>
              </div>
              <div v-if="envPrivilegedIds.length" class="eco-env-row">
                <span class="eco-env-label">环境变量特权成员：</span>
                <span v-for="id in envPrivilegedIds" :key="'ep-' + id" class="aah-badge aah-badge-sky aah-mono">{{ id }}</span>
              </div>
            </div>

            <div v-if="!siteRoles.length" class="empty-nodes">
              <Shield :size="24" />
              <p>暂无通过网页或 Bot 添加的动态角色成员</p>
            </div>
            <div v-else class="mail-list">
              <div v-for="r in siteRoles" :key="r.identifier" class="eco-row-item">
                <div class="eco-row-main">
                  <span class="aah-badge" :class="r.role === 'admin' ? 'aah-badge-emerald' : 'aah-badge-sky'">
                    {{ r.role === 'admin' ? '动态管理员' : '特权成员' }}
                  </span>
                  <strong class="aah-mono">{{ r.identifier }}</strong>
                  <span v-if="r.note" class="eco-note">{{ r.note }}</span>
                  <span class="eco-meta aah-mono">· {{ formatUnixTime(r.updated_at) }}</span>
                </div>
                <button
                  type="button"
                  class="aah-btn aah-btn-danger btn-sm"
                  @click="handleRemoveRole(r.identifier)"
                >
                  <Trash2 :size="13" />
                  <span>移除</span>
                </button>
              </div>
            </div>
          </section>

          <!-- Sub-tab 2: 赞助者监控与兑换码 -->
          <template v-else-if="ecoSubTab === 'sponsors'">
            <section class="aah-card section-card">
              <div class="section-head">
                <div class="section-title">
                  <Sparkles :size="18" class="text-amber" />
                  <h2>赞助提权与到期自动降级监控</h2>
                </div>
                <button
                  type="button"
                  class="aah-btn aah-btn-secondary btn-sm"
                  :disabled="sweepingSponsors"
                  @click="handleSweepSponsors"
                >
                  <Loader2 v-if="sweepingSponsors" :size="13" class="spin" />
                  <RefreshCw v-else :size="13" />
                  <span>立即巡检到期赞助</span>
                </button>
              </div>

              <form class="eco-form" @submit.prevent="handleGrantSponsor">
                <div class="controls-grid">
                  <div class="form-field">
                    <label>用户 ID 或 TG ID</label>
                    <input v-model="grantUserId" type="text" class="aah-input aah-mono" placeholder="输入用户 ID 或 TG ID" required />
                  </div>
                  <div class="form-field">
                    <label>目标配额等级</label>
                    <select v-model.number="grantLevel" class="aah-input" required>
                      <option :value="1">Lv.1 · VIP 2x（1,209,600 容量）</option>
                      <option :value="2">Lv.2 · VIP 3x（1,814,400 容量）</option>
                      <option :value="3">Lv.3 · VIP 4x（2,419,200 容量）</option>
                      <option :value="4">Lv.4 · VIP 5x 满级（3,024,000 容量）</option>
                    </select>
                  </div>
                  <div class="form-field">
                    <label>有效天数（0 = 永久）</label>
                    <input v-model.number="grantDays" type="number" min="0" class="aah-input aah-mono" required />
                  </div>
                  <div class="form-field">
                    <label>备注（选填）</label>
                    <input v-model="grantNote" type="text" class="aah-input" placeholder="例如 月度赞助 / 大节点贡献者" />
                  </div>
                </div>
                <div>
                  <button type="submit" class="aah-btn aah-btn-primary" :disabled="grantingSponsor">
                    <Loader2 v-if="grantingSponsor" :size="14" class="spin" />
                    <Sparkles v-else :size="14" />
                    <span>立即提权并加入监控</span>
                  </button>
                </div>
              </form>

              <div v-if="!sponsorList.length" class="empty-nodes">
                <Sparkles :size="24" />
                <p>暂无赞助提权记录（管理 Bot 每日 UTC 00:00 也会自动巡检到期降级）</p>
              </div>
              <div v-else class="mail-list">
                <div v-for="sp in sponsorList" :key="sp.id" class="eco-row-item">
                  <div class="eco-row-main">
                    <span
                      class="aah-badge"
                      :class="sp.status === 'active' ? 'aah-badge-emerald' : sp.status === 'expired' ? 'aah-badge-amber' : 'aah-badge-rose'"
                    >
                      {{ sp.status === 'active' ? '生效中' : sp.status === 'expired' ? '已到期' : '已撤销' }}
                    </span>
                    <span class="aah-badge aah-badge-indigo">Lv.{{ sp.level }}</span>
                    <strong class="aah-mono">{{ sp.user_id }}</strong>
                    <span v-if="sp.tg_id" class="eco-meta aah-mono">TG {{ sp.tg_id }}</span>
                    <span class="eco-meta">到期：{{ sp.expires_at ? formatUnixTime(sp.expires_at) : '永久' }}</span>
                    <span v-if="sp.note" class="eco-note">{{ sp.note }}</span>
                  </div>
                  <button
                    v-if="sp.status === 'active'"
                    type="button"
                    class="aah-btn aah-btn-danger btn-sm"
                    @click="handleRevokeSponsor(sp.id)"
                  >
                    撤销并降级
                  </button>
                </div>
              </div>
            </section>

            <section class="aah-card section-card">
              <div class="section-head">
                <div class="section-title">
                  <KeyRound :size="18" class="text-indigo" />
                  <h2>赞助兑换码生成器</h2>
                </div>
                <span class="aah-badge">用户在管理 Bot 发 /redeem 即可自助兑换</span>
              </div>
              <form class="eco-form" @submit.prevent="handleGenCode">
                <div class="controls-grid">
                  <div class="form-field">
                    <label>兑换配额等级</label>
                    <select v-model.number="genCodeLevel" class="aah-input" required>
                      <option :value="1">Lv.1 · VIP 2x（1,209,600 容量）</option>
                      <option :value="2">Lv.2 · VIP 3x（1,814,400 容量）</option>
                      <option :value="3">Lv.3 · VIP 4x（2,419,200 容量）</option>
                      <option :value="4">Lv.4 · VIP 5x 满级（3,024,000 容量）</option>
                    </select>
                  </div>
                  <div class="form-field">
                    <label>天数（0 = 永久）</label>
                    <input v-model.number="genCodeDays" type="number" min="0" class="aah-input aah-mono" required />
                  </div>
                  <div class="form-field">
                    <label>可用次数</label>
                    <input v-model.number="genCodeMaxUses" type="number" min="1" class="aah-input aah-mono" required />
                  </div>
                  <div class="form-field">
                    <label>备注</label>
                    <input v-model="genCodeNote" type="text" class="aah-input" placeholder="例如 社区活动奖励" />
                  </div>
                </div>
                <div>
                  <button type="submit" class="aah-btn aah-btn-primary" :disabled="generatingCode">
                    <Loader2 v-if="generatingCode" :size="14" class="spin" />
                    <KeyRound v-else :size="14" />
                    <span>生成赞助兑换码</span>
                  </button>
                </div>
              </form>

              <div v-if="redeemCodes.length" class="mail-list">
                <div v-for="c in redeemCodes" :key="c.code" class="eco-row-item">
                  <div class="eco-row-main">
                    <code class="eco-code">{{ c.code }}</code>
                    <span class="aah-badge aah-badge-indigo">Lv.{{ c.level }}</span>
                    <span class="eco-meta">{{ c.duration_days > 0 ? `${c.duration_days} 天` : '永久' }}</span>
                    <span class="eco-meta aah-mono">已用 {{ c.used_count }}/{{ c.max_uses }}</span>
                    <span v-if="c.note" class="eco-note">{{ c.note }}</span>
                  </div>
                  <div class="mail-item-badges">
                    <button
                      type="button"
                      class="aah-btn aah-btn-secondary btn-sm"
                      @click="copyValue('code-' + c.code, c.code)"
                    >
                      <Check v-if="copiedTag === 'code-' + c.code" :size="13" />
                      <Copy v-else :size="13" />
                      <span>{{ copiedTag === 'code-' + c.code ? '已复制' : '复制' }}</span>
                    </button>
                    <button type="button" class="aah-btn aah-btn-danger btn-sm" @click="handleDeleteCode(c.code)">
                      <Trash2 :size="13" />
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </template>

        </template>

        <!-- ═══════════════════════════════════════════ -->
        <!-- Tab 4: 官方认证第三方 Bot 管理（仅 CF 固定超管） -->
        <!-- ═══════════════════════════════════════════ -->
        <template v-else-if="isRootTgAdmin && activeTab === 'bots'">
          <section class="aah-card section-card">
            <div class="section-head">
              <div class="section-title">
                <Cpu :size="18" class="text-sky" />
                <h2>官方认证第三方 Bot 颁发与管理</h2>
              </div>
              <div class="ustat-head-actions">
                <span class="aah-badge aah-badge-indigo">仅 CF 固定超管可见</span>
                <button
                  type="button"
                  class="aah-btn aah-btn-secondary btn-sm"
                  :disabled="loadingPartnerBots"
                  @click="loadPartnerBots"
                >
                  <Loader2 v-if="loadingPartnerBots" :size="13" class="spin" />
                  <RefreshCw v-else :size="13" />
                  <span>刷新</span>
                </button>
              </div>
            </div>

            <div class="aah-alert aah-alert-sky msg-box">
              <Info :size="16" class="shrink-icon" />
              <div>
                <strong>全链路自动同步：</strong>签发或修改后直接写入共享 D1，主控 <code>aah-server</code>（60 秒内自动生效，无需再手动配置 <code>PARTNER_CLIENTS_JSON</code>）、OAuth 登录回跳白名单（<code>t.me/&lt;Bot&gt;</code>）以及官网公开页面 <a href="/partners" target="_blank">/partners</a> 都会自动同步。
              </div>
            </div>

            <form class="eco-form" @submit.prevent="handleSavePartnerBot">
              <div class="controls-grid">
                <div class="form-field">
                  <label>Client ID *（对方请求头 <code>X-Client</code>）</label>
                  <input v-model="botClientId" type="text" class="aah-input aah-mono" placeholder="例如 bot/partner-xxx" required />
                </div>
                <div class="form-field">
                  <label>Telegram Bot 用户名 *（不含 @ 或自动去除）</label>
                  <input v-model="botUsername" type="text" class="aah-input aah-mono" placeholder="例如 PartnerArchiveBot" required />
                </div>
                <div class="form-field">
                  <label>对外展示名称（官网 /partners 卡片标题）</label>
                  <input v-model="botDisplayName" type="text" class="aah-input" placeholder="留空默认使用 Bot 用户名" />
                </div>
                <div class="form-field">
                  <label>官方认证等级</label>
                  <select v-model="botTier" class="aah-select">
                    <option value="verified">verified · 官方认证 Bot</option>
                    <option value="partner">partner · 深度合作 Partner 级</option>
                  </select>
                </div>
                <div class="form-field">
                  <label>GP 扣费倍率（0=免扣，0.5=半价，1=原价）</label>
                  <input v-model.number="botGpMultiplier" type="number" step="0.1" min="0" max="5" class="aah-input aah-mono" required />
                </div>
                <div class="form-field">
                  <label>配额上限倍率（如 2 = 2 倍容量上限）</label>
                  <input v-model.number="botQuotaMultiplier" type="number" step="0.5" min="0.5" max="100" class="aah-input aah-mono" required />
                </div>
                <div class="form-field">
                  <label>优先调度节点 ID（选填，供自有节点合作方）</label>
                  <input v-model="botPreferNodeId" type="text" class="aah-input aah-mono" placeholder="留空走公共负载均衡池" />
                </div>
                <div class="form-field">
                  <label>对外简介 / 备注（选填，展示于 /partners）</label>
                  <input v-model="botNote" type="text" class="aah-input" placeholder="例如 支持内联画廊预览与一键原档解析" />
                </div>
              </div>

              <div class="notify-filter-btns" style="margin: 6px 0 14px;">
                <label class="bot-check-item">
                  <input v-model="botEnabled" type="checkbox" />
                  <span>启用认证（停用时拒绝密钥且从 /partners 隐藏）</span>
                </label>
                <label class="bot-check-item">
                  <input v-model="botAllowPreviewCheck" type="checkbox" />
                  <span>允许调用缓存预检接口（<code>/api/v1/partner/cache-check</code>）</span>
                </label>
                <label class="bot-check-item">
                  <input v-model="botAllowOAuthHandoff" type="checkbox" />
                  <span>允许 OAuth 登录回跳（自动加入 <code>t.me/&lt;Bot&gt;</code> 白名单）</span>
                </label>
              </div>

              <div class="notify-filter-btns">
                <button type="submit" class="aah-btn aah-btn-primary" :disabled="savingBot">
                  <Loader2 v-if="savingBot" :size="14" class="spin" />
                  <Save v-else :size="14" />
                  <span>签发 / 更新认证 Bot</span>
                </button>
                <button
                  v-if="botClientId || botUsername"
                  type="button"
                  class="aah-btn aah-btn-secondary"
                  @click="resetPartnerBotForm"
                >
                  <span>清空表单</span>
                </button>
              </div>
            </form>

            <div v-if="!partnerBots.length" class="empty-nodes">
              <Cpu :size="24" />
              <p>暂无已认证第三方 Bot，在上方填写 Client ID 与 Bot 用户名即可一键签发密钥</p>
            </div>
            <div v-else class="mail-list">
              <div v-for="b in partnerBots" :key="b.client_id" class="eco-bot-card" :style="{ opacity: Number(b.enabled) === 1 ? 1 : 0.6 }">
                <div class="eco-row-item" style="border: 0; padding: 0; background: transparent;">
                  <div class="eco-row-main">
                    <span class="aah-badge" :class="Number(b.enabled) === 1 ? (b.tier === 'partner' ? 'aah-badge-emerald' : 'aah-badge-sky') : 'aah-badge-rose'">
                      {{ Number(b.enabled) !== 1 ? '已停用' : b.tier === 'partner' ? 'Partner 合作级' : '官方认证' }}
                    </span>
                    <strong>{{ b.display_name }}</strong>
                    <a :href="`https://t.me/${b.bot_username}`" target="_blank" rel="noopener noreferrer" class="aah-mono eco-meta">@{{ b.bot_username }}</a>
                    <span class="aah-badge aah-badge-indigo aah-mono">{{ b.client_id }}</span>
                  </div>
                  <div class="mail-item-badges">
                    <button
                      type="button"
                      class="aah-btn aah-btn-primary btn-sm"
                      @click="copyValue('guide-' + b.client_id, buildPartnerGuideSnippet(b))"
                    >
                      <Check v-if="copiedTag === 'guide-' + b.client_id" :size="13" />
                      <Copy v-else :size="13" />
                      <span>{{ copiedTag === 'guide-' + b.client_id ? '已复制接入模板' : '复制接入凭据' }}</span>
                    </button>
                    <button
                      type="button"
                      class="aah-btn aah-btn-secondary btn-sm"
                      @click="editPartnerBot(b)"
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      class="aah-btn aah-btn-secondary btn-sm"
                      @click="handleTogglePartnerBotEnabled(b)"
                    >
                      {{ Number(b.enabled) === 1 ? '停用' : '启用' }}
                    </button>
                    <button
                      type="button"
                      class="aah-btn aah-btn-secondary btn-sm"
                      @click="handleRotateBotSecret(b)"
                    >
                      轮换密钥
                    </button>
                    <button
                      type="button"
                      class="aah-btn aah-btn-danger btn-sm"
                      @click="handleDeletePartnerBot(b.client_id)"
                    >
                      <Trash2 :size="13" />
                    </button>
                  </div>
                </div>
                <div class="eco-bot-meta aah-mono">
                  <span>GP 倍率: <b>{{ b.gp_multiplier }}x</b></span>
                  <span>· 配额上限: <b>{{ b.quota_multiplier }}x</b></span>
                  <span v-if="b.prefer_node_id">· 优先节点: <b>{{ b.prefer_node_id }}</b></span>
                  <span>· 缓存预检: <b>{{ Number(b.allow_preview_check) === 1 ? '开启' : '关闭' }}</b></span>
                  <span>· OAuth 回跳: <b>{{ Number(b.allow_oauth_handoff) === 1 ? '白名单已放行' : '关闭' }}</b></span>
                  <span v-if="b.note">· {{ b.note }}</span>
                </div>
              </div>
            </div>
          </section>
        </template>

        <!-- ═══════════════════════════════════════════ -->
        <!-- Tab 2: ED25519 节点签发工具                  -->
        <!-- ═══════════════════════════════════════════ -->
        <template v-else-if="isSiteAdmin && activeTab === 'sign'">
          <section class="aah-card section-card">
            <div class="section-head">
              <div class="section-title">
                <FileSignature :size="18" class="text-indigo" />
                <h2>工作节点 ED25519 签发</h2>
              </div>
              <div class="mode-pills">
                <button
                  type="button"
                  class="mode-pill"
                  :class="{ active: signMode === 'server' }"
                  @click="signMode = 'server'"
                >
                  CF 服务端私钥
                </button>
                <button
                  type="button"
                  class="mode-pill"
                  :class="{ active: signMode === 'local' }"
                  @click="signMode = 'local'"
                >
                  本地离线签名
                </button>
              </div>
            </div>

            <p class="section-desc">
              与 <code>archive-at-home/server</code> 的 <code>ed25519.Verify(pubKey, []byte(nodeID), sig)</code> 完全字节级兼容。
              <template v-if="signMode === 'server'">
                使用 Cloudflare Pages Secret <code>NODE_PRIVATE_KEY</code> 在边缘服务端签发，私钥不离开云端。
              </template>
              <template v-else>
                本地离线模式完全在您的浏览器内存中计算签名，私钥绝不发送到任何网络服务器（支持 Go 64 字节私钥、32 字节种子或 PKCS#8 Base64）。
              </template>
            </p>

            <form class="sign-form" @submit.prevent="handleSignNode">
              <div v-if="signMode === 'local'" class="form-field">
                <label>ED25519 私钥（Base64，不上传）</label>
                <input
                  v-model="localPrivKey"
                  type="password"
                  class="aah-input aah-mono"
                  placeholder="粘贴 Base64 编码的 ED25519 私钥"
                  required
                />
              </div>

              <div v-if="isRootTgAdmin" class="controls-grid">
                <div class="form-field">
                  <label>节点主 TG ID 或 @用户名（选填，填写后自动绑定并提权）</label>
                  <input
                    v-model="signOwnerTgId"
                    type="text"
                    class="aah-input aah-mono"
                    placeholder="例如 123456789 或 @username"
                  />
                </div>
                <div class="form-field">
                  <label>节点备注（选填，留空默认使用对方 TG 名称）</label>
                  <input
                    v-model="signNodeNote"
                    type="text"
                    class="aah-input"
                    placeholder="例如 东京大带宽节点"
                  />
                </div>
              </div>

              <div v-if="isRootTgAdmin && signOwnerTgId.trim()" class="checkbox-row">
                <label class="check-item">
                  <input v-model="signAutoPrivilege" type="checkbox" />
                  <span>自动授予该用户官网特权成员身份（实时生效，不降级管理员）</span>
                </label>
                <label class="check-item">
                  <input v-model="signQueueForBot" type="checkbox" />
                  <span>挂起待 <code>@ArchiveAtHome_Loginbot</code> 自动私发给节点主（对方点 Start 即收）</span>
                </label>
              </div>

              <div class="form-field">
                <label>节点 ID（Node ID，不含冒号；填了上方 TG ID 时可留空自动生成）</label>
                <div class="search-row">
                  <input
                    v-model="signNodeIdInput"
                    type="text"
                    class="aah-input aah-mono"
                    :placeholder="signOwnerTgId.trim() ? '留空自动生成 node-用户名 或 node-TGID' : '例如 node-005 或 jp-tokyo-01'"
                    :required="!signOwnerTgId.trim()"
                  />
                  <button type="submit" class="aah-btn aah-btn-primary" :disabled="signingNode">
                    <Loader2 v-if="signingNode" :size="15" class="spin" />
                    <FileSignature v-else :size="15" />
                    <span>{{ signOwnerTgId.trim() ? '签发 + 绑定提权' : '生成节点签名' }}</span>
                  </button>
                </div>
              </div>
            </form>

            <div v-if="signClaimLink" class="aah-alert aah-alert-emerald msg-box">
              <CheckCircle2 :size="17" class="shrink-icon" />
              <div style="flex: 1;">
                <div>凭证已挂起待发！把此链接发给节点主，点一下 Start 即可自动领取 <code>config.yaml</code>：</div>
                <div class="copy-line" style="margin-top: 6px;">
                  <code class="aah-mono">{{ signClaimLink }}</code>
                  <button
                    type="button"
                    class="aah-btn aah-btn-secondary btn-sm"
                    @click="copyValue('claim-link', signClaimLink)"
                  >
                    {{ copiedTag === 'claim-link' ? '已复制链接' : '复制领取链接' }}
                  </button>
                </div>
              </div>
            </div>

            <div v-if="signResult" class="sign-result">
              <div class="sign-result-head">
                <span class="aah-badge aah-badge-emerald">签发成功 · {{ signResult.node_id }}</span>
                <div class="sign-result-actions">
                  <button
                    type="button"
                    class="aah-btn aah-btn-secondary btn-sm"
                    @click="copyValue('sig', signResult.signature)"
                  >
                    <Check v-if="copiedTag === 'sig'" :size="14" />
                    <Copy v-else :size="14" />
                    <span>{{ copiedTag === 'sig' ? '已复制签名' : '复制签名' }}</span>
                  </button>
                  <button
                    type="button"
                    class="aah-btn aah-btn-secondary btn-sm"
                    @click="copyValue('yaml', signResult.config_yaml)"
                  >
                    <Check v-if="copiedTag === 'yaml'" :size="14" />
                    <Copy v-else :size="14" />
                    <span>{{ copiedTag === 'yaml' ? '已复制 YAML' : '复制 config.yaml' }}</span>
                  </button>
                  <button
                    type="button"
                    class="aah-btn aah-btn-primary btn-sm"
                    @click="sendSignedNodeByEmail"
                  >
                    <Mail :size="14" />
                    <span>填入邮件发给志愿者</span>
                  </button>
                </div>
              </div>

              <div class="sign-field">
                <span>Signature (Base64)</span>
                <code class="aah-mono">{{ signResult.signature }}</code>
              </div>
              <div class="sign-field">
                <span>X-Auth-Token</span>
                <code class="aah-mono">{{ signResult.auth_token }}</code>
              </div>
              <div class="sign-field">
                <span>config.yaml 片段</span>
                <pre class="code-box aah-mono">{{ signResult.config_yaml }}</pre>
              </div>
            </div>
          </section>

          <!-- 已绑定节点归属台账 & 已有老节点补绑 -->
          <section class="aah-card section-card">
            <div class="section-head">
              <div class="section-title">
                <Server :size="17" class="text-emerald" />
                <h2>节点归属绑定台账（与 @ArchiveAtHome_Loginbot 实时共享）</h2>
              </div>
              <span class="aah-badge">{{ nodeBindings.length }} 台已绑定</span>
            </div>
            <p class="section-desc">
              支持给已有老节点（例如 <code>node-ddvd233</code>）不换密钥直接补绑 TG ID 并自动授予特权成员；为防越权接管节点，<b>新增绑定与解绑严格仅限 Cloudflare 环境变量 <code>ADMIN_TG_IDS</code> 中的超级管理员</b>。
            </p>

            <form v-if="isRootTgAdmin" class="eco-form" @submit.prevent="handleQuickBindNode">
              <div class="controls-grid">
                <div class="form-field">
                  <label>已有节点 ID</label>
                  <input v-model="quickBindNodeId" type="text" class="aah-input aah-mono" placeholder="例如 node-ddvd233" required />
                </div>
                <div class="form-field">
                  <label>节点主 TG ID 或 @用户名</label>
                  <input v-model="quickBindOwner" type="text" class="aah-input aah-mono" placeholder="数字 TG ID 或 @username" required />
                </div>
                <div class="form-field">
                  <label>备注（选填，默认 TG 名称）</label>
                  <input v-model="quickBindNote" type="text" class="aah-input" placeholder="例如 大节点贡献者" />
                </div>
              </div>
              <div>
                <button type="submit" class="aah-btn aah-btn-secondary" :disabled="savingBinding">
                  <Loader2 v-if="savingBinding" :size="14" class="spin" />
                  <Save v-else :size="14" />
                  <span>补绑已有节点并提权</span>
                </button>
              </div>
            </form>

            <div v-if="loadingBindings" class="empty-nodes">
              <Loader2 :size="20" class="spin text-indigo" />
              <p>正在加载节点绑定台账…</p>
            </div>
            <div v-else-if="!nodeBindings.length" class="empty-nodes">
              <Server :size="22" />
              <p>暂无绑定记录，在上方签发或补绑后即可自动关联节点主并展示在在线节点卡片中</p>
            </div>
            <div v-else class="mail-list">
              <div v-for="b in nodeBindings" :key="b.node_id" class="eco-row-item">
                <div class="eco-row-main">
                  <code class="eco-code">{{ b.node_id }}</code>
                  <span
                    class="aah-badge"
                    :class="b.delivery_status === 'pending' ? 'aah-badge-amber' : b.delivery_status === 'sent' ? 'aah-badge-emerald' : 'aah-badge-indigo'"
                  >
                    {{ b.delivery_status === 'pending' ? '⏳ 待 Bot 领取' : b.delivery_status === 'sent' ? '✅ 已私发投递' : '🔗 已绑定' }}
                  </span>
                  <strong>{{ b.note || b.owner_name || '—' }}</strong>
                  <span v-if="b.owner_tg_id" class="eco-meta aah-mono">
                    TG {{ b.owner_tg_id }}<template v-if="b.owner_username"> (@{{ b.owner_username }})</template>
                  </span>
                </div>
                <div class="mail-item-badges">
                  <button
                    v-if="isRootTgAdmin && b.delivery_status === 'pending'"
                    type="button"
                    class="aah-btn aah-btn-secondary btn-sm"
                    @click="copyValue('claim-' + b.node_id, 'https://t.me/ArchiveAtHome_Loginbot?start=claim_node')"
                  >
                    <Check v-if="copiedTag === 'claim-' + b.node_id" :size="13" />
                    <Copy v-else :size="13" />
                    <span>{{ copiedTag === 'claim-' + b.node_id ? '已复制' : '领取链接' }}</span>
                  </button>
                  <button
                    v-if="isRootTgAdmin"
                    type="button"
                    class="aah-btn aah-btn-secondary btn-sm"
                    title="仅解绑节点，保留对方权限"
                    @click="handleUnbindNode(b.node_id, false)"
                  >
                    解绑
                  </button>
                  <button
                    v-if="isRootTgAdmin"
                    type="button"
                    class="aah-btn aah-btn-danger btn-sm"
                    title="解绑并收回特权成员身份（若名下无其他节点）"
                    @click="handleUnbindNode(b.node_id, true)"
                  >
                    解绑并收权
                  </button>
                </div>
              </div>
            </div>
          </section>

          <!-- 可选辅助：本地生成全新 ED25519 公私钥对 -->
          <section class="aah-card section-card">
            <div class="section-head">
              <div class="section-title">
                <Sparkles :size="17" class="text-amber" />
                <h2>ED25519 密钥对生成器（离线）</h2>
              </div>
              <button
                type="button"
                class="aah-btn aah-btn-secondary"
                :disabled="generatingKeypair"
                @click="handleGenerateKeypair"
              >
                <KeyRound :size="15" />
                <span>生成全新公私钥对</span>
              </button>
            </div>
            <p class="section-desc">
              仅在初次部署或轮换中控密钥时使用：公钥填入后端 <code>NODE_VERIFY_KEY</code>，私钥妥善保存并可填入 Cloudflare Pages Secret <code>NODE_PRIVATE_KEY</code>。
            </p>
            <div v-if="generatedKeypair" class="keypair-box">
              <div class="sign-field">
                <span>公钥 NODE_VERIFY_KEY（32 字节 Base64，填到 Go Server）</span>
                <div class="copy-line">
                  <code class="aah-mono">{{ generatedKeypair.publicKey }}</code>
                  <button
                    type="button"
                    class="aah-btn aah-btn-secondary btn-sm"
                    @click="copyValue('pub', generatedKeypair.publicKey)"
                  >
                    {{ copiedTag === 'pub' ? '已复制' : '复制' }}
                  </button>
                </div>
              </div>
              <div class="sign-field">
                <span>私钥 NODE_PRIVATE_KEY（Go 64 字节 Base64，填到 CF Pages Secret）</span>
                <div class="copy-line">
                  <code class="aah-mono">{{ generatedKeypair.privateKey }}</code>
                  <button
                    type="button"
                    class="aah-btn aah-btn-secondary btn-sm"
                    @click="copyValue('priv', generatedKeypair.privateKey)"
                  >
                    {{ copiedTag === 'priv' ? '已复制' : '复制' }}
                  </button>
                </div>
              </div>
            </div>
          </section>
        </template>

        <!-- ═══════════════════════════════════════════ -->
        <!-- Tab 3: 官方邮件收发中心（共享 D1 收件箱 + 贴图发信 + 发信日志） -->
        <!-- ═══════════════════════════════════════════ -->
        <template v-else-if="isSiteAdmin && activeTab === 'mail'">
          <!-- 子导航与刷新 -->
          <div class="mail-toolbar">
            <div class="mode-pills">
              <button
                type="button"
                class="mode-pill"
                :class="{ active: mailSubTab === 'inbox' }"
                @click="mailSubTab = 'inbox'"
              >
                收件箱 ({{ inboxList.length }})
              </button>
              <button
                type="button"
                class="mode-pill"
                :class="{ active: mailSubTab === 'compose' }"
                @click="mailSubTab = 'compose'"
              >
                写邮件 / 贴图发信
              </button>
              <button
                type="button"
                class="mode-pill"
                :class="{ active: mailSubTab === 'outbox' }"
                @click="mailSubTab = 'outbox'"
              >
                发信日志 ({{ outboxList.length }})
              </button>
            </div>

            <div class="mail-toolbar-right">
              <a
                v-if="webmailUrl"
                :href="webmailUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="aah-btn aah-btn-secondary btn-sm"
              >
                <ExternalLink :size="14" />
                <span>外部邮箱</span>
              </a>
              <button
                type="button"
                class="aah-btn aah-btn-secondary btn-sm"
                @click="editingWebmail = !editingWebmail"
              >
                <span>{{ editingWebmail ? '收起' : '外部链接' }}</span>
              </button>
              <button
                type="button"
                class="aah-btn aah-btn-primary btn-sm"
                :disabled="loadingMail"
                @click="loadMailConfig"
              >
                <RefreshCw :size="14" :class="{ spin: loadingMail }" />
                <span>刷新</span>
              </button>
            </div>
          </div>

          <div v-if="editingWebmail" class="aah-card manual-card">
            <div class="form-field">
              <label>可选外部 Webmail 快捷链接（也可通过 Cloudflare 环境变量 <code>ADMIN_WEBMAIL_URL</code> 预设）</label>
              <div class="search-row">
                <input
                  v-model="webmailInput"
                  type="url"
                  class="aah-input aah-mono"
                  placeholder="https://mail.zoho.com 或 https://dash.cloudflare.com/"
                />
                <button type="button" class="aah-btn aah-btn-primary" @click="saveWebmailUrl">
                  保存
                </button>
              </div>
            </div>
          </div>

          <!-- Sub-tab A: D1 收件箱 -->
          <section v-if="mailSubTab === 'inbox'" class="aah-card section-card">
            <div class="section-head">
              <div class="section-title">
                <Inbox :size="18" class="text-emerald" />
                <h2>官方域名收件箱</h2>
              </div>
              <span class="aah-badge" :class="mailDbEnabled ? 'aah-badge-emerald' : 'aah-badge-amber'">
                {{ mailDbEnabled ? 'D1 共享收件箱已连接' : '待绑定 D1 (ANALYTICS_DB / MAIL_DB)' }}
              </span>
            </div>

            <div v-if="!inboxList.length" class="empty-nodes">
              <Inbox :size="28" />
              <p>
                {{
                  mailDbEnabled
                    ? '暂无收到的邮件（部署 ArchiveAtHome-MailWorker 并绑定同一个 D1 后，所有发往官方域名的邮件都会实时出现在这里）'
                    : '请在 Cloudflare Pages 绑定 D1 数据库（ANALYTICS_DB 或 MAIL_DB）以启用站内收件箱'
                }}
              </p>
            </div>

            <div v-else class="mail-list">
              <article v-for="item in inboxList" :key="item.id" class="mail-item">
                <div
                  class="mail-item-head"
                  @click="expandedMailId = expandedMailId === item.id ? '' : item.id"
                >
                  <div class="mail-item-main">
                    <div class="mail-subject">{{ item.subject }}</div>
                    <div class="mail-meta aah-mono">
                      <span>发件人: {{ item.from_addr }}</span>
                      <span>· {{ formatUnixTime(item.created_at) }}</span>
                    </div>
                  </div>
                  <div class="mail-item-badges">
                    <span v-if="item.attachments?.length" class="aah-badge aah-badge-sky">
                      <Paperclip :size="12" />
                      <span>{{ item.attachments.length }} 附件</span>
                    </span>
                    <button
                      type="button"
                      class="aah-btn aah-btn-primary btn-sm"
                      @click.stop="startReplyToMail(item)"
                    >
                      <Reply :size="13" />
                      <span>回复</span>
                    </button>
                    <button
                      type="button"
                      class="aah-btn aah-btn-danger btn-sm"
                      title="删除记录"
                      @click.stop="handleDeleteMail(item.id)"
                    >
                      <Trash2 :size="13" />
                    </button>
                  </div>
                </div>

                <div v-if="expandedMailId === item.id" class="mail-item-body">
                  <div class="mail-to-line aah-mono">收件箱：{{ item.to_addr }}</div>
                  <pre class="mail-body-pre">{{ item.body_text }}</pre>
                  <div
                    v-if="item.attachments?.some((a) => a.dataUrl && a.dataUrl.startsWith('data:image/'))"
                    class="mail-img-grid"
                  >
                    <div
                      v-for="(a, idx) in item.attachments.filter((x) => x.dataUrl && x.dataUrl.startsWith('data:image/'))"
                      :key="`img-${idx}`"
                      class="mail-img-card"
                    >
                      <img
                        :src="a.dataUrl"
                        :alt="a.filename"
                        class="mail-img-thumb"
                        @click="previewImage = { url: a.dataUrl!, name: a.filename }"
                      />
                      <div class="mail-img-caption">
                        <span class="aah-mono" :title="a.filename">{{ a.filename }}</span>
                        <a
                          :href="a.dataUrl"
                          :download="a.filename"
                          class="mail-img-dl"
                          @click.stop
                        >
                          下载 ({{ Math.max(1, Math.round((a.size || 0) / 1024)) }} KB)
                        </a>
                      </div>
                    </div>
                  </div>
                  <div v-if="item.attachments?.length" class="mail-att-list">
                    <span v-for="(a, idx) in item.attachments" :key="idx" class="aah-badge">
                      📎 {{ a.filename }} ({{ Math.max(1, Math.round((a.size || 0) / 1024)) }} KB)
                    </span>
                  </div>
                </div>
              </article>
            </div>
          </section>

          <!-- Sub-tab B: 写邮件（支持直接粘贴截图自动转内联 cid: 附件） -->
          <section v-else-if="mailSubTab === 'compose'" class="aah-card section-card">
            <div class="section-head">
              <div class="section-title">
                <Send :size="18" class="text-indigo" />
                <h2>官方域名发信</h2>
              </div>
              <span
                class="aah-badge"
                :class="mailSendEnabled ? 'aah-badge-emerald' : 'aah-badge-amber'"
              >
                {{ mailSendEnabled ? `发件人: ${mailFrom}` : '待配置 Resend' }}
              </span>
            </div>

            <div v-if="!mailSendEnabled" class="aah-alert aah-alert-amber msg-box">
              <Info :size="17" class="shrink-icon" />
              <div>
                在 Cloudflare Pages 环境变量中填入免费的 <code>RESEND_API_KEY</code> 与发件人 <code>MAIL_FROM</code>（如 <code>support@archive-at-home.org</code>）即可发信。
              </div>
            </div>

            <form class="mail-form" @submit.prevent="handleSendMail">
              <div class="controls-grid">
                <div class="form-field">
                  <label>收件人邮箱（多个用逗号分隔）</label>
                  <input
                    v-model="mailTo"
                    type="text"
                    class="aah-input aah-mono"
                    placeholder="contributor@example.com"
                    required
                  />
                </div>
                <div class="form-field">
                  <label>Reply-To 回复地址（选填）</label>
                  <input
                    v-model="mailReplyTo"
                    type="email"
                    class="aah-input aah-mono"
                    placeholder="留空则默认回复到发件人"
                  />
                </div>
              </div>

              <div class="form-field">
                <label>邮件主题</label>
                <input
                  v-model="mailSubject"
                  type="text"
                  class="aah-input"
                  placeholder="[Archive-At-Home] 官方通知"
                  required
                />
              </div>

              <div class="form-field">
                <label class="editor-label">
                  <span>邮件正文（支持 Ctrl+V 直接粘贴截图，发送时自动转为内联图片附件）</span>
                  <ImagePlus :size="14" class="text-indigo" />
                </label>
                <div
                  ref="mailEditorRef"
                  class="rich-editor"
                  contenteditable="true"
                  data-placeholder="输入正文内容，或直接 Ctrl+V 粘贴图片…"
                  @paste="handleEditorPaste"
                ></div>
              </div>

              <div class="mail-footer">
                <button type="submit" class="aah-btn aah-btn-primary" :disabled="sendingMail">
                  <Loader2 v-if="sendingMail" :size="15" class="spin" />
                  <Send v-else :size="15" />
                  <span>{{ sendingMail ? '发送中…' : '立即发送邮件' }}</span>
                </button>
              </div>
            </form>
          </section>

          <!-- Sub-tab C: 发信记录（汇总 Web 与 Telegram 两个渠道，含真实报错原因） -->
          <section v-else class="aah-card section-card">
            <div class="section-head">
              <div class="section-title">
                <Mail :size="18" class="text-amber" />
                <h2>发信记录（Web + Telegram）</h2>
              </div>
              <span class="aah-badge">最近 {{ outboxList.length }} 条</span>
            </div>

            <div v-if="!outboxList.length" class="empty-nodes">
              <Mail :size="28" />
              <p>暂无发信记录</p>
            </div>

            <div v-else class="mail-list">
              <article v-for="item in outboxList" :key="item.id" class="mail-item">
                <div
                  class="mail-item-head"
                  @click="expandedMailId = expandedMailId === item.id ? '' : item.id"
                >
                  <div class="mail-item-main">
                    <div class="mail-subject">{{ item.subject }}</div>
                    <div class="mail-meta aah-mono">
                      <span>收件人: {{ item.to_addr }}</span>
                      <span>· {{ formatUnixTime(item.created_at) }}</span>
                    </div>
                  </div>
                  <div class="mail-item-badges">
                    <span class="aah-badge aah-badge-indigo">{{ item.source }}</span>
                    <span
                      class="aah-badge"
                      :class="item.status === 'sent' ? 'aah-badge-emerald' : 'aah-badge-rose'"
                    >
                      {{ item.status === 'sent' ? '发送成功' : '发送失败' }}
                    </span>
                    <button
                      type="button"
                      class="aah-btn aah-btn-danger btn-sm"
                      title="删除记录"
                      @click.stop="handleDeleteMail(item.id)"
                    >
                      <Trash2 :size="13" />
                    </button>
                  </div>
                </div>

                <div v-if="expandedMailId === item.id || item.error_message" class="mail-item-body">
                  <div v-if="item.error_message" class="aah-alert aah-alert-rose err-inline">
                    <AlertCircle :size="15" class="shrink-icon" />
                    <span>失败原因：{{ item.error_message }}</span>
                  </div>
                  <pre v-if="expandedMailId === item.id" class="mail-body-pre">{{ item.body_text }}</pre>
                </div>
              </article>
            </div>
          </section>
        </template>
      </template>
    </div>

    <div
      v-if="previewImage"
      class="mail-lightbox"
      @click="previewImage = null"
    >
      <div class="mail-lightbox-inner" @click.stop>
        <div class="mail-lightbox-head">
          <span class="aah-mono">{{ previewImage.name }}</span>
          <div class="mail-lightbox-actions">
            <a
              :href="previewImage.url"
              :download="previewImage.name"
              class="aah-btn aah-btn-secondary btn-sm"
            >
              下载原图
            </a>
            <button
              type="button"
              class="aah-btn aah-btn-danger btn-sm"
              @click="previewImage = null"
            >
              关闭
            </button>
          </div>
        </div>
        <img :src="previewImage.url" :alt="previewImage.name" class="mail-lightbox-img" />
      </div>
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

.admin-tabs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  padding: 5px;
  border-radius: 14px;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.16);
  margin-bottom: 20px;
}

.admin-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 0;
  background: transparent;
  color: #94a3b8;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.16s ease;
}

.admin-tab:hover {
  color: #f8fafc;
}

.admin-tab.active {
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
  margin-bottom: 20px;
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
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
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

.section-desc {
  font-size: 13.5px;
  color: #94a3b8;
  line-height: 1.65;
  margin: 0 0 18px;
}

.mode-pills {
  display: inline-flex;
  padding: 3px;
  border-radius: 10px;
  background: rgba(2, 6, 23, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.16);
  gap: 4px;
}

.mode-pill {
  padding: 5px 11px;
  border-radius: 7px;
  border: 0;
  background: transparent;
  color: #94a3b8;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.mode-pill.active {
  background: rgba(99, 102, 241, 0.24);
  color: #ffffff;
}

.sign-form,
.mail-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.sign-result {
  margin-top: 20px;
  padding: 18px;
  border-radius: 14px;
  background: rgba(16, 185, 129, 0.08);
  border: 1px solid rgba(16, 185, 129, 0.26);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.sign-result-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.sign-result-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.btn-sm {
  padding: 7px 12px;
  font-size: 12.5px;
}

.sign-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.sign-field > span {
  font-size: 12px;
  font-weight: 600;
  color: #94a3b8;
}

.sign-field > code,
.copy-line > code {
  display: block;
  padding: 9px 12px;
  border-radius: 10px;
  background: rgba(2, 6, 23, 0.78);
  border: 1px solid rgba(148, 163, 184, 0.16);
  color: #c7d2fe;
  font-size: 12.5px;
  word-break: break-all;
  flex: 1;
}

.copy-line {
  display: flex;
  gap: 8px;
  align-items: center;
}

.code-box {
  margin: 0;
  padding: 12px 14px;
  border-radius: 10px;
  background: rgba(2, 6, 23, 0.82);
  border: 1px solid rgba(148, 163, 184, 0.16);
  color: #e2e8f0;
  font-size: 12.5px;
  line-height: 1.6;
  overflow-x: auto;
}

.keypair-box {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
  border-radius: 14px;
  background: rgba(2, 6, 23, 0.56);
  border: 1px solid rgba(245, 158, 11, 0.25);
}

.webmail-edit {
  margin-bottom: 14px;
}

.webmail-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.empty-inline {
  font-size: 13px;
  color: #94a3b8;
}

.mail-textarea {
  resize: vertical;
  line-height: 1.65;
}

.mail-footer {
  display: flex;
  justify-content: flex-end;
}

.mail-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}

.mail-toolbar-right {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.mail-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mail-item {
  border-radius: 14px;
  background: rgba(2, 6, 23, 0.58);
  border: 1px solid rgba(148, 163, 184, 0.14);
  overflow: hidden;
}

.mail-item-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  cursor: pointer;
  transition: background 0.15s ease;
}

.mail-item-head:hover {
  background: rgba(30, 41, 59, 0.45);
}

.mail-item-main {
  min-width: 0;
  flex: 1;
}

.mail-subject {
  font-size: 15px;
  font-weight: 700;
  color: #f8fafc;
  margin-bottom: 4px;
}

.mail-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
  color: #94a3b8;
}

.mail-item-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.mail-item-body {
  padding: 14px 16px 16px;
  border-top: 1px solid rgba(148, 163, 184, 0.12);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.mail-to-line {
  font-size: 12px;
  color: #94a3b8;
}

.mail-body-pre {
  margin: 0;
  padding: 12px 14px;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.12);
  color: #e2e8f0;
  font-family: var(--vp-font-family-base);
  font-size: 13.5px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
}

.mail-att-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.err-inline {
  padding: 10px 12px;
  font-size: 13px;
}

.editor-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.rich-editor {
  min-height: 220px;
  padding: 14px;
  border-radius: 12px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(2, 6, 23, 0.72);
  color: #f8fafc;
  font-size: 14px;
  line-height: 1.65;
  outline: none;
  overflow-wrap: anywhere;
}

.rich-editor:focus {
  border-color: #818cf8;
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.18);
}

.rich-editor:empty::before {
  content: attr(data-placeholder);
  color: #64748b;
}

.rich-editor :deep(img) {
  max-width: 100%;
  height: auto;
  border-radius: 8px;
  margin: 8px 0;
  display: block;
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
  gap: 10px;
  margin-bottom: 12px;
}

.node-id {
  font-weight: 700;
  color: #f8fafc;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-quota-badge {
  flex-shrink: 0;
  white-space: nowrap;
}

.eco-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-bottom: 18px;
}

.eco-env-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  margin-bottom: 16px;
  border-radius: 12px;
  background: rgba(2, 6, 23, 0.45);
  border: 1px solid rgba(148, 163, 184, 0.14);
}

.eco-env-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.eco-env-label {
  font-size: 12px;
  color: #94a3b8;
}

.eco-row-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(2, 6, 23, 0.56);
  border: 1px solid rgba(148, 163, 184, 0.14);
}

.eco-row-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.eco-note {
  font-size: 12.5px;
  color: #cbd5e1;
}

.eco-meta {
  font-size: 12px;
  color: #94a3b8;
}

.eco-code {
  padding: 3px 8px;
  border-radius: 6px;
  background: rgba(99, 102, 241, 0.16);
  color: #c7d2fe;
  font-size: 13px;
  font-weight: 700;
}

.eco-bot-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  border-radius: 12px;
  background: rgba(2, 6, 23, 0.56);
  border: 1px solid rgba(148, 163, 184, 0.16);
}

.eco-bot-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
  color: #94a3b8;
}

.eco-bot-meta b {
  color: #e2e8f0;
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

@media (max-width: 640px) {
  .admin-tabs {
    grid-template-columns: 1fr;
  }
}

.mail-img-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 12px;
  margin-top: 12px;
}

.mail-img-card {
  border-radius: 12px;
  overflow: hidden;
  border: 1px solid rgba(148, 163, 184, 0.2);
  background: rgba(15, 23, 42, 0.72);
  display: flex;
  flex-direction: column;
}

.mail-img-thumb {
  width: 100%;
  max-height: 200px;
  object-fit: contain;
  background: rgba(2, 6, 23, 0.85);
  cursor: zoom-in;
  display: block;
}

.mail-img-caption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  font-size: 11px;
  color: #cbd5e1;
}

.mail-img-caption span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mail-img-dl {
  color: #818cf8;
  text-decoration: none;
  flex-shrink: 0;
}

.mail-img-dl:hover {
  text-decoration: underline;
}

.mail-lightbox {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: rgba(2, 6, 23, 0.84);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.mail-lightbox-inner {
  max-width: min(92vw, 980px);
  max-height: 90vh;
  background: #0f172a;
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-radius: 16px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mail-lightbox-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
  color: #e2e8f0;
}

.mail-lightbox-actions {
  display: flex;
  gap: 8px;
}

.mail-lightbox-img {
  max-width: 100%;
  max-height: 76vh;
  object-fit: contain;
  border-radius: 10px;
  background: rgba(2, 6, 23, 0.9);
}
.checkbox-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.55);
  border: 1px solid rgba(148, 163, 184, 0.14);
}

.check-item {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--aah-text-secondary);
  cursor: pointer;
}

.check-item input[type='checkbox'] {
  width: 15px;
  height: 15px;
  accent-color: #6366f1;
}

.node-item-selected {
  border-color: rgba(99, 102, 241, 0.72) !important;
  box-shadow: 0 0 0 1px rgba(99, 102, 241, 0.35), 0 8px 24px rgba(99, 102, 241, 0.14);
}

.outdated-pill {
  display: inline-block;
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
  color: #fbbf24;
  background: rgba(245, 158, 11, 0.16);
  border: 1px solid rgba(245, 158, 11, 0.34);
  vertical-align: middle;
}

.node-card-footer {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid rgba(148, 163, 184, 0.12);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.node-select-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #cbd5e1;
  cursor: pointer;
}

.node-select-toggle input[type='checkbox'] {
  width: 14px;
  height: 14px;
  accent-color: #6366f1;
}

.node-notify-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid rgba(99, 102, 241, 0.35);
  background: rgba(99, 102, 241, 0.14);
  color: #c7d2fe;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.16s ease, border-color 0.16s ease;
}

.node-notify-btn:hover {
  background: rgba(99, 102, 241, 0.28);
  border-color: rgba(129, 140, 248, 0.6);
  color: #ffffff;
}

.node-unbound-hint {
  font-size: 11.5px;
  color: #64748b;
}

.notify-toolbar {
  margin-bottom: 12px;
}

.notify-filter-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.notify-chip-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}

.notify-node-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 12px;
  border-radius: 10px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  background: rgba(2, 6, 23, 0.56);
  color: #cbd5e1;
  font-size: 12.5px;
  cursor: pointer;
  transition: all 0.16s ease;
}

.notify-node-chip:hover {
  border-color: rgba(129, 140, 248, 0.45);
  background: rgba(30, 41, 59, 0.72);
}

.notify-node-chip.selected {
  border-color: rgba(99, 102, 241, 0.85);
  background: rgba(99, 102, 241, 0.22);
  color: #ffffff;
}

.notify-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}

.notify-dot.online {
  background: #34d399;
  box-shadow: 0 0 6px rgba(52, 211, 153, 0.7);
}

.notify-dot.offline {
  background: #64748b;
}

.notify-chip-id {
  font-weight: 700;
}

.notify-chip-note {
  color: #94a3b8;
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notify-node-chip.selected .notify-chip-note {
  color: #e0e7ff;
}

.notify-chip-ver {
  padding: 1px 6px;
  border-radius: 6px;
  font-size: 11px;
  background: rgba(15, 23, 42, 0.72);
  color: #94a3b8;
}

.notify-templates {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
}

.notify-tpl-label {
  font-size: 12.5px;
  font-weight: 600;
  color: #94a3b8;
}

.notify-submit-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.notify-results-box,
.notify-history-box {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid rgba(148, 163, 184, 0.14);
}

.notify-results-title {
  font-size: 13px;
  font-weight: 700;
  color: #e2e8f0;
  margin-bottom: 10px;
}

.notify-result-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  background: rgba(2, 6, 23, 0.45);
  margin-bottom: 6px;
  font-size: 12.5px;
}

.user-stats-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 12px;
}

.ustat-card {
  padding: 14px 16px;
  border-radius: 12px;
  background: rgba(2, 6, 23, 0.48);
  border: 1px solid rgba(148, 163, 184, 0.16);
}

.ustat-tg {
  border-color: rgba(56, 189, 248, 0.28);
}

.ustat-google {
  border-color: rgba(251, 191, 36, 0.28);
}

.ustat-both {
  border-color: rgba(52, 211, 153, 0.3);
}

.ustat-label {
  font-size: 12.5px;
  font-weight: 600;
  color: #94a3b8;
  margin-bottom: 6px;
}

.ustat-val {
  font-size: 26px;
  font-weight: 800;
  color: #f8fafc;
  line-height: 1.15;
  margin-bottom: 6px;
}

.ustat-sub {
  font-size: 12px;
  color: #94a3b8;
}

.ustat-sub strong {
  color: #e2e8f0;
}

.ustat-head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ustat-range-group {
  display: inline-flex;
  padding: 2px;
  border-radius: 8px;
  background: rgba(2, 6, 23, 0.55);
  border: 1px solid rgba(148, 163, 184, 0.16);
}

.ustat-range-btn {
  padding: 4px 9px;
  font-size: 12px;
  font-weight: 600;
  color: #94a3b8;
  background: transparent;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.ustat-range-btn:hover {
  color: #e2e8f0;
}

.ustat-range-btn.active {
  background: rgba(99, 102, 241, 0.28);
  color: #e0e7ff;
}

.ugrowth-panel {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid rgba(148, 163, 184, 0.14);
}

.ugrowth-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
}

.ugrowth-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 13.5px;
  color: #e2e8f0;
}

.ugrowth-tz {
  font-size: 11.5px;
  color: #64748b;
}

.ugrowth-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.ug-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  color: #cbd5e1;
  background: rgba(2, 6, 23, 0.55);
  border: 1px solid rgba(148, 163, 184, 0.16);
}

.ug-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.dot-tg { background: #38bdf8; }
.dot-g { background: #fbbf24; }
.dot-bind { background: #34d399; }

.ugrowth-chart {
  display: flex;
  align-items: flex-end;
  gap: 6px;
  height: 152px;
  padding: 12px 8px 4px;
  border-radius: 12px;
  background: rgba(2, 6, 23, 0.45);
  border: 1px solid rgba(148, 163, 184, 0.12);
  overflow-x: auto;
}

.ugrowth-chart.compact {
  gap: 3px;
}

.ug-col {
  flex: 1 1 0;
  min-width: 20px;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
}

.ugrowth-chart.compact .ug-col {
  min-width: 12px;
}

.ug-val {
  font-size: 10.5px;
  color: #94a3b8;
  min-height: 14px;
  line-height: 14px;
}

.ug-bars {
  width: 100%;
  flex: 1;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 2px;
}

.ug-stack-bar,
.ug-bind-bar {
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 1px;
}

.ug-stack-bar {
  width: 12px;
}

.ug-bind-bar {
  width: 6px;
}

.ugrowth-chart.compact .ug-stack-bar {
  width: 7px;
}

.ugrowth-chart.compact .ug-bind-bar {
  width: 4px;
}

.ug-seg {
  width: 100%;
  border-radius: 3px 3px 1px 1px;
  transition: height 0.25s ease;
}

.seg-tg {
  background: linear-gradient(180deg, #38bdf8, #0284c7);
}

.seg-g {
  background: linear-gradient(180deg, #fbbf24, #d97706);
}

.seg-bind {
  background: linear-gradient(180deg, #34d399, #059669);
}

.ug-date {
  font-size: 10px;
  color: #64748b;
  min-height: 14px;
  white-space: nowrap;
}

.tab-alert-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  margin-left: 2px;
}

.tab-alert-dot.dot-rose {
  background: #f43f5e;
  box-shadow: 0 0 6px rgba(244, 63, 94, 0.7);
}

.tab-alert-dot.dot-amber {
  background: #f59e0b;
  box-shadow: 0 0 6px rgba(245, 158, 11, 0.7);
}

.bot-check-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: #cbd5e1;
  cursor: pointer;
  padding: 5px 10px;
  border-radius: 8px;
  background: rgba(2, 6, 23, 0.45);
  border: 1px solid rgba(148, 163, 184, 0.14);
}

.bot-check-item input {
  accent-color: #6366f1;
}
</style>
