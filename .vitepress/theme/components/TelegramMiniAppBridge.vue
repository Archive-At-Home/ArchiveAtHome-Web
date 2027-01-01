<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vitepress'
import { Loader2 } from 'lucide-vue-next'
import { useAuthStore } from '../lib/api'
import {
  getTelegramWebApp,
  isTelegramMiniApp,
  resolveMiniAppBotId,
} from '../lib/telegram-miniapp'

const route = useRoute()
const { state, initAuthFromStorage, loginWithTelegramMiniApp } = useAuthStore()

const autoLoggingIn = ref(false)
const authHint = ref('')

let backClickHandler: (() => void) | null = null

function syncBackButton() {
  const tg = getTelegramWebApp()
  if (!tg?.BackButton || !isTelegramMiniApp()) return
  const p = (route.path || '/').replace(/\.html$/i, '')
  const isEntry = p === '/account' || p === '/' || p === ''
  try {
    if (isEntry) {
      tg.BackButton.hide?.()
    } else {
      tg.BackButton.show?.()
    }
  } catch {
    // ignore
  }
}

function cleanMiniAppQueryParams() {
  if (typeof window === 'undefined') return
  try {
    const url = new URL(window.location.href)
    if (!url.searchParams.has('tg_app') && !url.searchParams.has('botId')) return
    url.searchParams.delete('tg_app')
    url.searchParams.delete('botId')
    window.history.replaceState({}, '', url.pathname + url.search + url.hash)
  } catch {
    // ignore
  }
}

onMounted(async () => {
  initAuthFromStorage()

  const botId = resolveMiniAppBotId()
  cleanMiniAppQueryParams()

  if (!isTelegramMiniApp()) return
  const tg = getTelegramWebApp()
  if (!tg) return

  document.documentElement.classList.add('aah-tg-miniapp')

  try {
    tg.ready?.()
    tg.expand?.()
    tg.setHeaderColor?.('#020617')
    tg.setBackgroundColor?.('#020617')
  } catch {
    // ignore unsupported methods on older TG clients
  }

  if (tg.BackButton?.onClick) {
    backClickHandler = () => {
      window.history.back()
    }
    try {
      tg.BackButton.onClick(backClickHandler)
    } catch {
      // ignore
    }
  }
  syncBackButton()

  // 检测是否需要静默免密登录（未登录，或当前已登录的 TG 账号与 Mini App 当前用户不一致）
  const tgUserId = tg.initDataUnsafe?.user?.id
  const alreadyMatched =
    Boolean(state.apiKey) &&
    Boolean(state.user?.telegram_id) &&
    (!tgUserId || Number(state.user?.telegram_id) === Number(tgUserId))

  if (alreadyMatched) return

  autoLoggingIn.value = true
  authHint.value = '正在通过 Telegram Mini App 自动登录…'
  try {
    await loginWithTelegramMiniApp(tg.initData || '', botId)
    authHint.value = ''
  } catch (err: any) {
    authHint.value = `Mini App 自动登录失败：${err?.message || '请稍后重试'}`
    window.setTimeout(() => {
      authHint.value = ''
    }, 4500)
  } finally {
    autoLoggingIn.value = false
  }
})

watch(
  () => route.path,
  () => {
    syncBackButton()
  }
)

onBeforeUnmount(() => {
  const tg = getTelegramWebApp()
  if (tg?.BackButton?.offClick && backClickHandler) {
    try {
      tg.BackButton.offClick(backClickHandler)
    } catch {
      // ignore
    }
  }
})
</script>

<template>
  <Teleport to="body">
    <div v-if="autoLoggingIn || authHint" class="tg-miniapp-toast">
      <Loader2 v-if="autoLoggingIn" :size="14" class="spin" />
      <span>{{ authHint }}</span>
    </div>
  </Teleport>
</template>

<style scoped>
.tg-miniapp-toast {
  position: fixed;
  left: 50%;
  bottom: calc(18px + env(safe-area-inset-bottom, 0px));
  transform: translateX(-50%);
  z-index: 10000;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100vw - 32px);
  padding: 10px 16px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.94);
  border: 1px solid rgba(129, 140, 248, 0.4);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
  color: #e2e8f0;
  font-size: 13px;
  font-weight: 500;
  backdrop-filter: blur(10px);
}

.spin {
  animation: tgma-spin 1s linear infinite;
}

@keyframes tgma-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
</style>
