<script setup lang="ts">
import { onMounted } from 'vue'
import { BarChart3, LogIn, Shield, User } from 'lucide-vue-next'
import { useAuthStore } from '../lib/api'

const { state, isLoggedIn, isSiteAdmin, canViewMonitor, initAuthFromStorage } = useAuthStore()

onMounted(() => {
  initAuthFromStorage()
})
</script>

<template>
  <div class="nav-auth-wrap">
    <template v-if="canViewMonitor">
      <a href="/stats" class="nav-admin-link" title="访客与点击统计">
        <BarChart3 :size="14" />
        <span>统计</span>
      </a>
      <a
        href="/admin"
        class="nav-admin-link nav-admin-shield"
        :title="isSiteAdmin ? '管理后台' : '在线节点状态（特权只读）'"
      >
        <Shield :size="14" />
        <span>{{ isSiteAdmin ? '管理' : '节点' }}</span>
      </a>
    </template>

    <a v-if="isLoggedIn" href="/account" class="nav-auth-pill logged-in" title="前往账户控制台">
      <span class="nav-avatar">
        <User :size="13" />
      </span>
      <span class="nav-name">{{ state.user?.nickname || state.user?.id }}</span>
      <span v-if="state.balance !== null" class="nav-gp">{{ Number(state.balance).toLocaleString('en-US') }} GP</span>
    </a>
    <a v-else href="/account" class="nav-auth-pill" title="登录 Archive-At-Home">
      <LogIn :size="14" />
      <span>登录</span>
    </a>
  </div>
</template>

<style scoped>
.nav-auth-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: 12px;
}

.nav-admin-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  color: #fcd34d;
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.3);
  text-decoration: none;
  transition: all 0.16s ease;
  white-space: nowrap;
}

.nav-admin-link:hover {
  background: rgba(245, 158, 11, 0.24);
  color: #ffffff;
}

.nav-auth-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 13px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  color: #e2e8f0;
  background: rgba(99, 102, 241, 0.16);
  border: 1px solid rgba(129, 140, 248, 0.35);
  text-decoration: none;
  transition: all 0.18s ease;
  white-space: nowrap;
}

.nav-auth-pill:hover {
  background: rgba(99, 102, 241, 0.28);
  border-color: rgba(129, 140, 248, 0.55);
  color: #ffffff;
}

.nav-auth-pill.logged-in {
  background: rgba(15, 23, 42, 0.85);
  border-color: rgba(16, 185, 129, 0.35);
  padding: 4px 10px 4px 5px;
}

.nav-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 999px;
  background: linear-gradient(135deg, #6366f1, #10b981);
  color: #ffffff;
}

.nav-name {
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nav-gp {
  font-size: 11px;
  font-family: var(--vp-font-family-mono);
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.16);
  color: #6ee7b7;
}

@media (max-width: 767px) {
  .nav-auth-wrap {
    margin-left: 8px;
  }
  .nav-gp,
  .nav-admin-link span {
    display: none;
  }
}
</style>
