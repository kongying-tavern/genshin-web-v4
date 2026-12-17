<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { computed, useTemplateRef } from 'vue'

const props = defineProps<{
  index: number
  levelCount: number
  loaded?: number
  total: number
  label: string
}>()

const { width } = useElementSize(useTemplateRef('bar'))
const barHeight = 24
const gridStyle = computed(() => {
  const rows = 2 + Math.round((6 * props.index) / Math.max(1, props.levelCount - 1))
  const pitch = barHeight / rows
  const gap = Math.max(1, pitch / 6)
  // 末列右侧无需留间距，只统计能完整显示的方格。
  const columns = Math.floor((width.value + gap) / pitch)
  let fullRows = 0
  let remainder = 0
  if (columns && props.total && props.loaded) {
    const cells = columns * rows
    // 取最接近的整格，区分尚未开始、缓存中和全部完成。
    const filled =
      props.loaded >= props.total
        ? cells
        : Math.min(cells - 1, Math.max(1, Math.round((props.loaded * cells) / props.total)))
    fullRows = Math.floor(filled / columns)
    remainder = filled % columns
  }
  return {
    'height': `${barHeight}px`,
    '--pitch': `${pitch}px`,
    '--square': `${pitch - gap}px`,
    '--grid-width': `${columns * pitch}px`,
    '--filled-height': `${fullRows * pitch}px`,
    '--remainder-width': `${remainder * pitch}px`,
  }
})
</script>

<template>
  <div
    ref="bar"
    class="tile-level-bar"
    role="progressbar"
    :aria-label="label"
    :aria-valuemin="0"
    :aria-valuemax="total"
    :aria-valuenow="loaded"
    :style="gridStyle"
  />
</template>

<style scoped>
.tile-level-bar {
  width: 100%;
  overflow: clip;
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
  mask-size: var(--grid-width) 100%;
  mask-repeat: no-repeat;
  mask-composite: intersect;
}
.tile-level-bar::before,
.tile-level-bar::after {
  content: '';
  display: block;
  background: var(--menu-accent);
}
.tile-level-bar::before {
  height: var(--filled-height);
}
.tile-level-bar::after {
  width: var(--remainder-width);
  height: var(--pitch);
}
</style>
