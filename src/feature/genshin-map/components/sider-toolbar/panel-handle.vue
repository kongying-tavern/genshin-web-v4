<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const emit = defineEmits<{ dismiss: [] }>()
const offset = defineModel<number | null>({ required: true })
let gesture: { id: number; start: number; time: number } | undefined
let moved = false

function start(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0) return
  const handle = event.currentTarget as HTMLButtonElement
  handle.setPointerCapture(event.pointerId)
  gesture = { id: event.pointerId, start: event.clientY, time: event.timeStamp }
  moved = false
}

function move(event: PointerEvent) {
  if (gesture?.id !== event.pointerId) return
  const distance = event.clientY - gesture.start
  if (!moved && Math.abs(distance) < 4) return
  moved = true
  // Resist upward pulls and long drags, keeping the navigation reachable.
  offset.value = distance < 0 ? -10 * Math.tanh(-distance / 45) : 140 * Math.tanh(distance / 140)
}

function finish(event: PointerEvent) {
  if (gesture?.id !== event.pointerId) return
  const distance = event.clientY - gesture.start
  const elapsed = event.timeStamp - gesture.time
  if (
    event.type === 'pointerup' &&
    moved &&
    (distance > 80 || (distance > 36 && distance > elapsed * 0.65))
  ) {
    emit('dismiss')
  }
  gesture = undefined
  offset.value = null
}

function onClick(event: MouseEvent) {
  if (!event.detail || !moved) emit('dismiss')
}
</script>

<template>
  <button
    type="button"
    data-panel-handle
    :aria-label="t('sider.panel.dismiss')"
    @pointerdown="start"
    @pointermove="move"
    @pointerup="finish"
    @lostpointercapture="finish"
    @click="onClick"
  />
</template>

<style scoped>
button {
  position: absolute;
  inset: 0 auto auto 50%;
  display: none;
  width: 80px;
  height: 44px;
  margin-inline-start: -40px;
  touch-action: none;
  cursor: grab;
  border-radius: 10px;
}
button::before {
  content: '';
  position: absolute;
  inset: 7px 20px auto;
  height: 4px;
  border-radius: 4px;
  background: #f5e5c2ab;
}
button:active {
  cursor: grabbing;
}
button:active::before {
  background: #fff3d5;
}
</style>
