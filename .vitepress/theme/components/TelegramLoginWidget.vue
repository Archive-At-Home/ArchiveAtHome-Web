<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { ExternalLink, Loader2 } from 'lucide-vue-next'
import { TELEGRAM_LOGIN_BOT, useAuthStore } from '../lib/api'

const props = withDefaults(
  defineProps<{
    botUsername?: string
    showFallback?: boolean
  }>(),
  {
    botUsername: TELEGRAM_LOGIN_BOT,
    showFallback: true,
  }
)

const emit = defineEmits<{
  (e: 'success'): void
  (e: 'error', msg: string): void
}>()

const { loginWithTelegramWidget, getTelegramLoginUrl, openAuthPopup } = useAuthStore()

const hostRef = ref<HTMLDivElement | null>(null)
const widgetLoading = ref(true)
const authenticating = ref(false)
const popupPending = ref(false)

const callbackName = `__aahTgAuth_${Math.random().toString(36).slice(2, 10)}`

function mountWidget() {
  if (typeof window === 'undefined' || !hostRef.value) return
  hostRef.value.innerHTML = ''
  widgetLoading.value = true

  ;(window as any)[callbackName] = async (user: Record<string, unknown>) => {
    authenticating.value = true
    try {
      await loginWithTelegramWidget(user)
      emit('success')
    } catch (err: any) {
      emit('error', err?.message || 'Telegram 登录验证失败，请重试')
    } finally {
      authenticating.value = false
    }
  }

  const script = document.createElement('script')
  script.async = true
  script.src = 'https://telegram.org/js/telegram-widget.js?22'
  script.setAttribute('data-telegram-login', props.botUsername)
  script.setAttribute('data-size', 'large')
  script.setAttribute('data-radius', '10')
  script.setAttribute('data-onauth', `${callbackName}(user)`)
  script.setAttribute('data-request-access', 'write')
  script.onload = () => {
    window.setTimeout(() => {
      widgetLoading.value = false
    }, 350)
  }
  script.onerror = () => {
    widgetLoading.value = false
  }
  hostRef.value.appendChild(script)
}

function handleFallbackPopup() {
  popupPending.value = true
  const url = getTelegramLoginUrl('/account.html', true)
  openAuthPopup(url, {
    onSuccess: () => {
      popupPending.value = false
      emit('success')
    },
    onError: (msg) => {
      popupPending.value = false
      emit('error', msg)
    },
    onClose: () => {
      popupPending.value = false
    },
  })
}

onMounted(() => {
  mountWidget()
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    try {
      delete (window as any)[callbackName]
    } catch {
      ;(window as any)[callbackName] = undefined
    }
  }
})
</script>

<template>
  <div class="tg-inline-box">
    <div class="tg-inline-head">
      <div class="tg-inline-title">
        <strong>使用 Telegram 登录（推荐）</strong>
        <small>直接享有 7 天全额配额 · 支持助推频道解锁 5x VIP</small>
      </div>
    </div>

    <div class="tg-widget-stage">
      <div v-if="authenticating" class="tg-auth-status">
        <Loader2 :size="16" class="spin" />
        <span>正在完成 Telegram 身份认证…</span>
      </div>
      <div v-show="!authenticating" class="tg-widget-clip">
        <div ref="hostRef" class="tg-widget-host"></div>
      </div>
      <div v-if="widgetLoading && !authenticating" class="tg-loading-hint">
        <Loader2 :size="13" class="spin" />
        <span>正在加载 Telegram 官方按钮…</span>
      </div>
    </div>

    <div v-if="showFallback" class="tg-fallback-row">
      <button
        type="button"
        class="tg-fallback-link"
        :disabled="popupPending"
        @click="handleFallbackPopup"
      >
        <Loader2 v-if="popupPending" :size="12" class="spin" />
        <ExternalLink v-else :size="12" />
        <span>{{ popupPending ? '等待弹窗完成登录…' : '按钮未显示或需要切换账号？改用独立弹窗登录' }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.tg-inline-box {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: 14px;
  background: linear-gradient(135deg, rgba(34, 158, 217, 0.14), rgba(56, 189, 248, 0.06));
  border: 1px solid rgba(56, 189, 248, 0.28);
}

.tg-inline-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.tg-inline-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.tg-inline-title strong {
  font-size: 14px;
  color: #f8fafc;
}

.tg-inline-title small {
  font-size: 12px;
  color: #bae6fd;
  opacity: 0.9;
}

.tg-widget-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 48px;
  gap: 6px;
}

/* 关键修复：将 iframe 所在容器独立声明 color-scheme: light，彻底消除深色模式下 Telegram 按钮外圈黑框 */
.tg-widget-clip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color-scheme: light;
  border-radius: 10px;
  overflow: hidden;
  line-height: 0;
}

.tg-widget-host {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
}

.tg-auth-status,
.tg-loading-hint {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #bae6fd;
}

.tg-fallback-row {
  display: flex;
  justify-content: center;
  padding-top: 2px;
}

.tg-fallback-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 0;
  background: transparent;
  color: #94a3b8;
  font-size: 12px;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 6px;
  transition: color 0.15s ease;
}

.tg-fallback-link:hover:not(:disabled) {
  color: #e2e8f0;
  text-decoration: underline;
}

.tg-fallback-link:disabled {
  opacity: 0.7;
  cursor: wait;
}

.spin {
  animation: tg-spin 1s linear infinite;
}

@keyframes tg-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
</style>
