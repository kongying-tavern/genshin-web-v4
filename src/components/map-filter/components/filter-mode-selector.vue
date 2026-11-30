<script setup lang="ts">
const selectedIndex = defineModel<number>('selectedIndex', { default: 0 })

const filterOptions = [
  { label: '基本筛选', value: 'basic' },
  { label: '高阶筛选', value: 'advanced' },
]
</script>

<template>
  <div class="relative flex" :style="{ '--index': selectedIndex }">
    <!-- 滑块 -->
    <div
      class="absolute inset-y-0 w-1/2 rounded-lg bg-[--color-brand-1] shadow motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-in-out"
      style="transform: translateX(calc(var(--index) * 100%))"
    />

    <!-- 选项 -->
    <div
      v-for="(filter, index) in filterOptions"
      :key="filter.value"
      class="filter-mode relative z-10 flex-1 px-1 h-8 text-sm leading-8 text-center select-none motion-safe:transition-colors motion-safe:duration-150"
      :class="index === selectedIndex ? 'text-[--color-brand-5]' : 'text-[--gl-6]'"
      @pointerdown="selectedIndex = index"
    >
      {{ filter.label }}
    </div>
  </div>
</template>

<style scoped>
@container map-filter (height < 12rem) {
  .filter-mode {
    font-size: 0.75rem;
  }
}
</style>
