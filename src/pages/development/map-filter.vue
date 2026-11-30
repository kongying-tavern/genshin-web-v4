<script setup lang="ts">
import { useUrlSearchParams } from '@vueuse/core'
import MapFilter from '@/components/map-filter/map-filter.vue'

definePage({
  meta: {
    title: '筛选器',
  },
})

const params = useUrlSearchParams<{
  selectedAreaCode?: string
}>('history')
</script>

<template>
  <div class="w-full h-full flex">
    <!-- 亮色模式开发区域 -->
    <div class="relative flex-1 bg-light">
      <MapFilter
        v-model:area-code="params.selectedAreaCode"
        class="filter-demo"
        style="color-scheme: light"
      />
    </div>

    <!-- 暗色模式开发区域 -->
    <div class="relative flex-1 bg-dark">
      <MapFilter
        v-model:area-code="params.selectedAreaCode"
        class="filter-demo"
        style="color-scheme: dark"
      />
    </div>
  </div>
</template>

<style scoped>
.filter-demo {
  position: absolute;
  inset: 2rem auto auto 2rem;
  inline-size: min(24rem, calc(100% - 4rem));
  block-size: min(30rem, calc(100% - 4rem));
  padding: 0.25rem;
  border-radius: 0.75rem;
  background: var(--gl-0);
  box-shadow: 0 0 0.5rem var(--gl-3);
}
</style>
