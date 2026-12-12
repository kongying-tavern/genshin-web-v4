<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  index: number
  levelCount: number
  loaded?: number
  total: number
  label: string
}>()

// 随层级加密到 2–8 行方格，同一宽度内可以直接比较各层缓存进度。
const rows = computed(() => 2 + Math.round((6 * props.index) / Math.max(1, props.levelCount - 1)))
const coverage = computed(() => (props.total ? (100 * (props.loaded ?? 0)) / props.total : 0))
</script>

<template>
  <div
    class="tile-level-bar"
    role="progressbar"
    :aria-label="label"
    :aria-valuemin="0"
    :aria-valuemax="total"
    :aria-valuenow="loaded"
    :style="{ '--rows': rows, '--coverage': `${coverage}%` }"
  />
</template>

<style scoped>
.tile-level-bar {
  --bar-height: 24px;
  --pitch: calc(var(--bar-height) / var(--rows));
  --square: calc(var(--pitch) - clamp(1px, var(--pitch) / 6, 2px));
  width: 100%;
  height: var(--bar-height);
  background: color-mix(in oklab, var(--menu-muted) 34%, var(--menu-paper));
  mask-image:
    repeating-linear-gradient(
      to right,
      #000 0 var(--square),
      transparent var(--square) var(--pitch)
    ),
    repeating-linear-gradient(
      to bottom,
      #000 0 var(--square),
      transparent var(--square) var(--pitch)
    );
  mask-composite: intersect;
}
.tile-level-bar::before {
  content: '';
  display: block;
  height: 100%;
  background: var(--menu-accent);
  transform-origin: left;
  scale: var(--coverage) 1;
}
@media (prefers-reduced-motion: no-preference) {
  .tile-level-bar::before {
    transition: scale 260ms var(--menu-ease);
  }
}
</style>
