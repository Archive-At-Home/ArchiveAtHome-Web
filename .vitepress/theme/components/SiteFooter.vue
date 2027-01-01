<script setup lang="ts">
import { Heart } from 'lucide-vue-next'
import { useAuthStore } from '../lib/api'

const { isSiteAdmin, canViewMonitor } = useAuthStore()
</script>

<template>
  <footer class="aah-footer">
    <div class="aah-footer-inner">
      <div class="footer-brand">
        <span>© {{ new Date().getFullYear() }} Archive-At-Home · Open Source Project</span>
      </div>
      <div class="aah-footer-links">
        <a href="/docs/guide/overview">使用文档</a>
        <a href="/docs/api/server">API 参考</a>
        <a href="/tools">小工具与商店</a>
        <a href="/account">账户控制台</a>
        <template v-if="canViewMonitor">
          <a href="/stats">访客统计</a>
          <a href="/admin">{{ isSiteAdmin ? '管理后台' : '在线节点' }}</a>
        </template>
        <a href="https://1235789gzy1.github.io/HV-Pocket/" target="_blank" rel="noopener noreferrer">HV Pocket</a>
        <a href="https://t.me/ArchiveAtHome" target="_blank" rel="noopener noreferrer">Telegram 频道</a>
        <a href="https://github.com/Archive-At-Home/archive-at-home" target="_blank" rel="noopener noreferrer">GitHub</a>
      </div>
      <div class="footer-love">
        <span>Made with</span>
        <Heart class="heart-icon" :size="14" />
        <span>for simpler archiving</span>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.footer-love {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #64748b;
}

.heart-icon {
  color: #f43f5e;
  fill: #f43f5e;
}
</style>
