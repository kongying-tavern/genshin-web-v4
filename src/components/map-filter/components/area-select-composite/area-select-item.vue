<script lang="ts">
export interface AreaSelectItemProps {
  area: AreaVo
  iconUrl?: string
  selected: boolean
}
</script>

<script setup lang="ts">
import type { AreaVo } from '@/api/services/main/globals'

defineProps<AreaSelectItemProps>()
</script>

<template>
  <div
    class="area-select-item h-12 flex items-center gap-2 px-2 cursor-pointer"
    :class="{ 'is-selected font-bold': selected }"
  >
    <div class="size-6 shrink-0 rounded overflow-hidden relative">
      <div
        v-if="iconUrl"
        class="absolute inset-0 bg-contain bg-center bg-no-repeat bg-current"
        :style="{
          mask: `url(${iconUrl})`,
          maskSize: 'contain',
        }"
      />
      <div v-else class="absolute inset-0 flex items-center justify-center">
        <slot name="fallbackIcon" />
      </div>
    </div>
    <span class="text-sm line-clamp-2 leading-tight" :title="area.name">{{ area.name }}</span>
  </div>
</template>

<style scoped>
.area-select-item {
  border-radius: 10px;
  margin-inline: 3px;
}
.area-select-item.is-selected {
  background: var(--menu-tint);
  color: var(--menu-accent);
}
@media (hover: hover) {
  .area-select-item:not(.is-selected):hover {
    background: color-mix(in oklab, var(--menu-line) 50%, transparent);
  }
}
@media (prefers-reduced-motion: no-preference) {
  .area-select-item {
    transition:
      background 220ms var(--menu-ease),
      color 220ms var(--menu-ease),
      transform 260ms var(--menu-spring);
  }
  .area-select-item:active {
    transform: scale(0.95);
  }
}
</style>
