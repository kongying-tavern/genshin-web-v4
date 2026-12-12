<script setup lang="ts">
import { ref } from 'vue'
import ChromaHueCanvas from './components/ChromaHueCanvas.vue'
import HexDisplay from './components/HexDisplay.vue'
import LightnessSlider from './components/LightnessSlider.vue'
import { useChromaHueCanvas } from './hooks/useChromaHueCanvas'
import { useLightnessSlider } from './hooks/useLightnessSlider'
import { useOklchHex } from './hooks/useOklchHex'

const SIZE = 180

// 核心状态
const l = defineModel<number>('l', { default: 0.6 })
const c = defineModel<number>('c', { default: 0.1 })
const h = defineModel<number>('h', { default: 48 })
const emit = defineEmits<{ begin: []; commit: []; cancel: [] }>()

// 子组件模板 ref
const chromaCanvasComp = ref<InstanceType<typeof ChromaHueCanvas>>()
const lSliderComp = ref<InstanceType<typeof LightnessSlider>>()

// Canvas 相关逻辑
const { thumbLeft, thumbTop, onCanvasDown, onCanvasMove, onCanvasUp } = useChromaHueCanvas(
  chromaCanvasComp,
  l,
  c,
  h,
  SIZE,
)

// L 滑块相关逻辑
const { lThumbTop, lGradient, onLDown, onLMove, onLUp } = useLightnessSlider(lSliderComp, l, c, h)

// Hex 双向桥接
const { hex } = useOklchHex(l, c, h)

let editingHex = false
function beginHex() {
  if (editingHex) return
  editingHex = true
  emit('begin')
}

function cancelHex() {
  if (!editingHex) return
  editingHex = false
  emit('cancel')
}

function changeHex(value: string) {
  if (hex.value.toLowerCase() === value.toLowerCase()) return cancelHex()
  beginHex()
  hex.value = value
  editingHex = false
  emit('commit')
}

function beginDrag(event: PointerEvent, onDown: (event: PointerEvent) => void) {
  // 先提交正在输入的 Hex 值，再为新的拖动捕获修订号。
  if (editingHex && document.activeElement instanceof HTMLInputElement)
    document.activeElement.blur()
  emit('begin')
  onDown(event)
}

function changeLightness(value: number) {
  emit('begin')
  l.value = value
  emit('commit')
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="color-tracks">
      <!-- C × H 色域画布 -->
      <ChromaHueCanvas
        ref="chromaCanvasComp"
        :thumb-left="thumbLeft"
        :thumb-top="thumbTop"
        @pointerdown="beginDrag($event, onCanvasDown)"
        @pointermove="onCanvasMove"
        @pointerup="onCanvasUp() && emit('commit')"
        @pointercancel="onCanvasUp() && emit('cancel')"
      />

      <!-- 亮度 (L) 滑块 -->
      <LightnessSlider
        ref="lSliderComp"
        :l-thumb-top="lThumbTop"
        :l-gradient="lGradient"
        :lightness="l"
        @change="changeLightness"
        @pointerdown="beginDrag($event, onLDown)"
        @pointermove="onLMove"
        @pointerup="onLUp() && emit('commit')"
        @pointercancel="onLUp() && emit('cancel')"
      />
    </div>

    <!-- Hex 输入 + 数值显示 -->
    <HexDisplay
      :hex="hex"
      :l="l"
      :c="c"
      :h="h"
      @input="beginHex"
      @focusout="cancelHex"
      @update:hex="changeHex"
    />
  </div>
</template>

<style scoped>
.color-tracks {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 44px;
  height: clamp(120px, 44cqi, 152px);
  gap: 6px;
  margin-inline-end: -8px;
}
@media (prefers-reduced-motion: no-preference) {
  .color-tracks :deep(.picker-thumb) {
    transition: scale 260ms var(--menu-spring);
  }
  .color-tracks :deep(:is(:active, :focus-visible) > .picker-thumb) {
    scale: 1.2;
  }
}
</style>
