<script setup lang="ts">
import { useEventListener } from '@vueuse/core'

const props = defineProps<{ disabled?: boolean }>()
const pointerId = ref<number>()
const pointerInside = ref(false)
const keyHeld = ref('')
let cancelledPointer: number | undefined

const press = computed(() => {
  if (pointerId.value !== undefined) return pointerInside.value ? 'inside' : 'outside'
  return keyHeld.value ? 'inside' : undefined
})

function resetPress() {
  pointerId.value = undefined
  keyHeld.value = ''
}

function onPointerDown(event: PointerEvent) {
  if (props.disabled || !event.isPrimary || event.button !== 0) return
  const button = event.currentTarget as HTMLButtonElement
  // 解除触屏的隐式捕获，让拖出和抬起命中手指实际所在的元素。
  if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId)
  cancelledPointer = undefined
  pointerId.value = event.pointerId
  pointerInside.value = true
}

function onPointerBoundary(event: PointerEvent) {
  if (event.pointerId !== pointerId.value) return
  pointerInside.value = event.type === 'pointerenter'
  if (pointerInside.value && event.buttons === 0) resetPress()
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === ' ' || event.key === 'Enter') keyHeld.value = event.key
}

function onKeyUp(event: KeyboardEvent) {
  if (event.key === keyHeld.value) keyHeld.value = ''
}

function onClickCapture(event: MouseEvent) {
  // 轻微拖出后，浏览器仍可能在起点合成 click。
  if (!event.isTrusted || !event.detail || cancelledPointer === undefined) return
  if ('pointerId' in event && event.pointerId !== cancelledPointer) return
  event.preventDefault()
  event.stopImmediatePropagation()
  cancelledPointer = undefined
}

// 按住拖出时保留白环，在按钮外松手也要清除。
const gestureWindow = computed(() => (press.value ? window : undefined))
useEventListener(
  gestureWindow,
  ['pointerup', 'pointercancel'],
  (event: PointerEvent) => {
    if (event.pointerId !== pointerId.value) return
    if (!pointerInside.value) cancelledPointer = event.pointerId
    pointerId.value = undefined
  },
  true,
)
useEventListener(gestureWindow, 'blur', resetPress)
watch(() => props.disabled, resetPress)
</script>

<template>
  <button
    type="button"
    class="game-button"
    :class="{ 'game-button--with-icon': $slots.icon }"
    :data-press="press"
    :disabled="disabled"
    @pointerdown="onPointerDown"
    @pointerenter="onPointerBoundary"
    @pointerleave="onPointerBoundary"
    @click.capture="onClickCapture"
    @keydown="onKeyDown"
    @keyup="onKeyUp"
    @blur="resetPress"
  >
    <span v-if="$slots.icon" class="game-button__badge" aria-hidden="true">
      <span class="game-button__icon"><slot name="icon" /></span>
    </span>
    <span class="game-button__label"><slot /></span>
  </button>
</template>

<style scoped>
.game-button {
  --ring-opacity: 0;
  --ring-fade: 80ms;
  --press-duration: 167ms;
  position: relative;
  isolation: isolate;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  max-inline-size: 100%;
  min-block-size: 2.3333em;
  padding: 0.35em 1.35em;
  border: 0;
  border-radius: 9999px;
  appearance: none;
  background: transparent;
  color: #3d4052;
  font-family: 'HYWenHei-85W', 'MiSans', 'Microsoft YaHei', 'PingFang SC', sans-serif;
  font-size: var(--game-button-font-size, 1.6875rem);
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.2;
  text-align: center;
  vertical-align: middle;
  cursor: pointer;
  user-select: none;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}

.game-button--with-icon {
  justify-content: flex-start;
  column-gap: 1.074em;
  padding-inline: 0.407em 1.815em;
}

/* 只改变胶囊轮廓，保持命中区、徽章和文字的位置。 */
.game-button::before,
.game-button::after {
  content: '';
  position: absolute;
  z-index: -1;
  border-radius: inherit;
  pointer-events: none;
}

.game-button::before {
  inset: 0;
  background-color: #ebe3d6;
  box-shadow:
    inset 0 0.05em #eee9e4,
    inset 0 -0.1em rgb(83 66 52 / 3%),
    0 0.04em 0.22em rgb(47 42 45 / 14%);
}

.game-button::after {
  inset: -0.037em;
  border: 0.075em solid #fff;
  box-shadow:
    inset 0 0 0 0.035em rgb(255 255 255 / 75%),
    inset 0 0 0 0.14em rgb(108 97 91 / 13%),
    0 0 0.24em rgb(255 255 255 / 34%);
  opacity: var(--ring-opacity);
  transition: opacity var(--ring-fade) ease-out;
}

.game-button__badge {
  display: grid;
  flex: none;
  place-items: center;
  inline-size: 1.5556em;
  aspect-ratio: 1;
  border-radius: 50%;
  background-color: #2f3038;
  color: #ffcb2d;
  pointer-events: none;
}

.game-button__icon {
  display: grid;
  place-items: center;
  inline-size: 62%;
  aspect-ratio: 1;
  line-height: 1;
}

.game-button__icon > :slotted(*) {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.game-button__label {
  min-inline-size: 0;
  overflow-wrap: anywhere;
  pointer-events: none;
}

@media (hover: hover) {
  .game-button:enabled:hover {
    --ring-opacity: 1;
    --ring-fade: 0s;
  }
}

.game-button:focus-visible,
.game-button[data-press='outside'] {
  --ring-opacity: 1;
  --ring-fade: 0s;
  outline: none;
}

.game-button:enabled[data-press='inside'] {
  --ring-opacity: 0;
  --ring-fade: 0s;
  color: #fffffa;
}

.game-button[data-press='inside']::before {
  --held-glow: 0 0 0.08em rgb(248 218 163 / 38%), 0 0 0.31em 0.13em rgb(235 205 213 / 24%);
  inset: 0.11em;
  background-color: #c6b39c;
  box-shadow: var(--held-glow);
  animation: shell-flash var(--press-duration) linear;
}

.game-button[data-press='inside'] .game-button__label {
  animation: label-flash 100ms linear;
}

.game-button[data-press='inside'] .game-button__badge {
  background-color: #97805a;
  color: #fffd60;
  animation: badge-flash var(--press-duration) ease-out;
}

@keyframes shell-flash {
  0% {
    background-color: #fffcc9;
    box-shadow: 0 0 0.3em 0.08em rgb(255 241 169 / 75%);
  }
  20% {
    background-color: #fefac0;
  }
  40% {
    background-color: #fbe0b3;
  }
  60% {
    background-color: #dec7a5;
  }
  100% {
    background-color: #c6b39c;
    box-shadow: var(--held-glow);
  }
}

@keyframes label-flash {
  0% {
    color: #cda85f;
  }
  33% {
    color: #e5c57c;
  }
  67% {
    color: #f9e1ae;
  }
  100% {
    color: #fffffa;
  }
}

@keyframes badge-flash {
  0% {
    background-color: #efce83;
    opacity: 0.68;
  }
  100% {
    background-color: #97805a;
    opacity: 1;
  }
}

.game-button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

@media (prefers-reduced-motion: reduce) {
  .game-button::after {
    transition: none;
  }
  .game-button[data-press='inside']::before,
  .game-button[data-press='inside'] .game-button__label,
  .game-button[data-press='inside'] .game-button__badge {
    animation: none;
  }
}
</style>
