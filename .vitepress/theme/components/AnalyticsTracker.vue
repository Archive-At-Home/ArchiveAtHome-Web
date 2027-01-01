<script setup lang="ts">
import { onMounted, watch } from 'vue'
import { useRoute } from 'vitepress'
import { trackPageview } from '../lib/tracker'

const route = useRoute()

onMounted(() => {
  trackPageview(route.path)
})

watch(
  () => route.path,
  (newPath) => {
    trackPageview(newPath)
  }
)
</script>

<template>
  <span class="aah-tracker-hook" aria-hidden="true"></span>
</template>

<style scoped>
.aah-tracker-hook {
  display: none;
}
</style>
