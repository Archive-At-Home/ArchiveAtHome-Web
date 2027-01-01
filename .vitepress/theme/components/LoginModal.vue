<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Send,
  Sparkles,
  X,
} from 'lucide-vue-next'
import TelegramLoginWidget from './TelegramLoginWidget.vue'
import { useAuthStore } from '../lib/api'

const {
  state,
  closeLoginModal,
  refreshProfile,
  getGoogleLoginUrl,
  openAuthPopup,
} = useAuthStore()

const activeTab = ref<'oauth' | 'apikey'>('oauth')
const manualApiKey = ref('')
const submitting = ref(false)
const googlePending = ref(false)
const errorMsg = ref('')
const successMsg = ref('')

watch(
  () => state.loginModalOpen,
  (open) => {
    if (open) {
      errorMsg.value = ''
      successMsg.value = ''
      googlePending.value = false
    }
  }
)

function handleKeydown(ev: KeyboardEvent) {
  if (ev.key === 'Escape' && state.loginModalOpen) {
    closeLoginModal()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
})

function handleTelegramSuccess() {
  errorMsg.value = ''
  closeLoginModal()
}

function handleTelegramError(msg: string) {
  errorMsg.value = msg
}

function handleGooglePopupLogin() {
  errorMsg.value = ''
  googlePending.value = true
  const baseUrl = new URL(getGoogleLoginUrl('/account.html'))
  const redirectParam = baseUrl.searchParams.get('redirect_url')
  if (redirectParam) {
    const rUrl = new URL(redirectParam)
    rUrl.searchParams.set('popup', '1')
    baseUrl.searchParams.set('redirect_url', rUrl.toString())
  }

  openAuthPopup(baseUrl.toString(), {
    onSuccess: () => {
      googlePending.value = false
      closeLoginModal()
    },
    onError: (msg) => {
      googlePending.value = false
      errorMsg.value = msg
    },
    onClose: () => {
      googlePending.value = false
    },
  })
}

async function handleApiKeySubmit() {
  errorMsg.value = ''
  successMsg.value = ''
  const key = manualApiKey.value.trim()
  if (!key) {
    errorMsg.value = '请输入 API Key（例如 sk-xxxxxxxx）'
    return
  }
  submitting.value = true
  try {
    await refreshProfile(key)
    manualApiKey.value = ''
    closeLoginModal()
  } catch (err: any) {
    errorMsg.value = err?.message || 'API Key 验证失败'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="state.loginModalOpen"
      class="aah-modal-backdrop"
      @click.self="closeLoginModal"
    >
      <div class="aah-modal-dialog" role="dialog" aria-modal="true" aria-label="登录 Archive-At-Home">
        <div class="modal-head">
          <div>
            <h3>登录 Archive-At-Home</h3>
            <p>无需离开当前页面，内嵌验证即可同步账户与 GP 配额。</p>
          </div>
          <button
            type="button"
            class="modal-close"
            title="关闭"
            @click="closeLoginModal"
          >
            <X :size="18" />
          </button>
        </div>

        <div class="modal-tabs">
          <button
            type="button"
            class="modal-tab"
            :class="{ active: activeTab === 'oauth' }"
            @click="activeTab = 'oauth'; errorMsg = ''"
          >
            <Send :size="14" />
            <span>Telegram / Google</span>
          </button>
          <button
            type="button"
            class="modal-tab"
            :class="{ active: activeTab === 'apikey' }"
            @click="activeTab = 'apikey'; errorMsg = ''"
          >
            <KeyRound :size="14" />
            <span>API Key</span>
          </button>
        </div>

        <div v-if="errorMsg" class="aah-alert aah-alert-rose modal-alert">
          <AlertCircle :size="16" class="shrink-icon" />
          <span>{{ errorMsg }}</span>
        </div>
        <div v-if="successMsg" class="aah-alert aah-alert-emerald modal-alert">
          <CheckCircle2 :size="16" class="shrink-icon" />
          <span>{{ successMsg }}</span>
        </div>

        <div v-if="activeTab === 'oauth'" class="modal-body">
          <TelegramLoginWidget
            @success="handleTelegramSuccess"
            @error="handleTelegramError"
          />

          <button
            type="button"
            class="aah-btn aah-btn-secondary google-popup-btn"
            :disabled="googlePending"
            @click="handleGooglePopupLogin"
          >
            <Loader2 v-if="googlePending" :size="16" class="spin" />
            <svg v-else class="google-svg" viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            </svg>
            <span>{{ googlePending ? '等待 Google 弹窗完成登录…' : '使用 Google 账号登录（1 天基础配额）' }}</span>
          </button>

          <div class="tier-note">
            <Sparkles :size="13" class="text-amber shrink-icon" />
            <span>TG 登录默认享 7 天容量（604,800 GP），助推官方频道可免费解锁 5x VIP。</span>
          </div>
        </div>

        <form v-else class="modal-body" @submit.prevent="handleApiKeySubmit">
          <p class="apikey-tip">
            粘贴从 <code>@ArchiveAtHome_Loginbot</code> 或账户中心获取的 <code>sk-...</code> API Key 即可登录。
          </p>
          <input
            v-model="manualApiKey"
            type="password"
            class="aah-input aah-mono"
            placeholder="sk-xxxxxxxxxxxxxxxxxxxx"
            autocomplete="off"
            required
          />
          <button type="submit" class="aah-btn aah-btn-primary submit-btn" :disabled="submitting">
            <Loader2 v-if="submitting" :size="15" class="spin" />
            <span>验证并登录</span>
          </button>
        </form>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.aah-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(2, 6, 23, 0.72);
  backdrop-filter: blur(8px);
}

.aah-modal-dialog {
  width: 100%;
  max-width: 460px;
  padding: 22px 24px 24px;
  border-radius: 18px;
  background: linear-gradient(180deg, rgba(15, 23, 42, 0.98), rgba(9, 13, 24, 0.98));
  border: 1px solid rgba(129, 140, 248, 0.28);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55);
  color: #f8fafc;
}

.modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}

.modal-head h3 {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: #f8fafc;
}

.modal-head p {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: #94a3b8;
}

.modal-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: 10px;
  background: rgba(30, 41, 59, 0.65);
  color: #cbd5e1;
  cursor: pointer;
  flex-shrink: 0;
}

.modal-close:hover {
  background: rgba(51, 65, 85, 0.9);
  color: #ffffff;
}

.modal-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding: 4px;
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.9);
  border: 1px solid rgba(148, 163, 184, 0.14);
  margin-bottom: 16px;
}

.modal-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 0;
  border-radius: 9px;
  padding: 8px 10px;
  font-size: 13px;
  font-weight: 600;
  color: #94a3b8;
  background: transparent;
  cursor: pointer;
  transition: all 0.15s ease;
}

.modal-tab.active {
  background: rgba(99, 102, 241, 0.24);
  color: #e0e7ff;
}

.modal-alert {
  margin-bottom: 14px;
}

.modal-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.google-popup-btn {
  width: 100%;
  justify-content: center;
  padding: 11px 14px;
}

.google-svg {
  flex-shrink: 0;
}

.tier-note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(30, 41, 59, 0.55);
  border: 1px solid rgba(148, 163, 184, 0.12);
  font-size: 12px;
  color: #94a3b8;
  line-height: 1.5;
}

.apikey-tip {
  margin: 0;
  font-size: 12.5px;
  color: #94a3b8;
  line-height: 1.55;
}

.submit-btn {
  width: 100%;
  justify-content: center;
}

.shrink-icon {
  flex-shrink: 0;
  margin-top: 1px;
}

.text-amber {
  color: #fbbf24;
}

.spin {
  animation: modal-spin 1s linear infinite;
}

@keyframes modal-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
</style>
