<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n({ useScope: 'global' })
const props = defineProps<{
  lThumbTop: string
  lGradient: string
  lightness: number
}>()

const emit = defineEmits<{
  pointerdown: [e: PointerEvent]
  pointermove: [e: PointerEvent]
  pointerup: []
  pointercancel: []
  change: [value: number]
}>()

function handleKey(event: KeyboardEvent) {
  const level = props.lightness
  let next: number
  if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') next = Math.max(0, level - 0.01)
  else if (event.key === 'ArrowUp' || event.key === 'ArrowRight') next = Math.min(1, level + 0.01)
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = 1
  else return
  event.preventDefault()
  if (next !== level) emit('change', next)
}

const lTrackRef = ref<HTMLElement>()

defineExpose({ lTrackRef })
</script>

<template>
  <div
    ref="lTrackRef"
    class="lightness"
    role="slider"
    tabindex="0"
    aria-orientation="vertical"
    :aria-label="t('sider.appearance.lightness')"
    :aria-valuenow="Math.round(lightness * 100)"
    style="touch-action: none"
    @keydown="handleKey"
    @pointerdown="$emit('pointerdown', $event)"
    @pointermove="$emit('pointermove', $event)"
    @pointerup="$emit('pointerup')"
    @pointercancel="$emit('pointercancel')"
  >
    <div class="track" :style="{ background: lGradient }" />
    <div
      class="picker-thumb pointer-events-none absolute left-1/2 h-3 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2px] border-white shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
      :style="{ top: lThumbTop }"
    />
  </div>
</template>

<style scoped>
.lightness {
  position: relative;
  display: flex;
  justify-content: center;
  border-radius: 10px;
  user-select: none;
  cursor: pointer;
}
.track {
  width: 22px;
  border-radius: 11px;
  box-shadow: inset 0 0 0 1px var(--menu-line);
  pointer-events: none;
}
</style>
