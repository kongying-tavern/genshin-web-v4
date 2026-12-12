<script setup lang="ts">
import { ColorFieldInput, ColorFieldRoot } from 'reka-ui'
import { useI18n } from 'vue-i18n'

const { t } = useI18n({ useScope: 'global' })

defineProps<{
  hex: string
  l: number
  c: number
  h: number
}>()

defineEmits<{
  'update:hex': [value: string]
}>()
</script>

<template>
  <div class="flex items-center gap-2">
    <ColorFieldRoot
      class="hex-field"
      :model-value="hex"
      @update:model-value="$emit('update:hex', $event)"
    >
      <span class="swatch" :style="{ backgroundColor: hex }" />
      <ColorFieldInput class="hex-input font-mono" :aria-label="t('sider.appearance.color')" />
    </ColorFieldRoot>
    <span class="values">
      <span>L {{ (l * 100).toFixed(0) }}%</span>
      <span>C {{ c.toFixed(2) }}</span>
      <span>H {{ Math.round(h) }}°</span>
    </span>
  </div>
</template>

<style scoped>
.hex-field {
  position: relative;
}
.hex-input {
  width: 122px;
  height: 40px;
  padding-inline-start: 36px;
  background: transparent;
  border-radius: 10px;
  border: 1px solid var(--menu-line);
  font-size: 14px;
}
.swatch {
  position: absolute;
  left: 8px;
  top: 10px;
  pointer-events: none;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px var(--menu-line);
}
.values {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  flex: 1;
  column-gap: 8px;
  color: var(--menu-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.values span {
  white-space: nowrap;
}
@media (pointer: coarse) {
  .hex-input {
    font-size: 16px;
  }
}
@media (hover: hover) {
  .hex-input:hover {
    border-color: var(--menu-accent);
  }
}
@media (prefers-reduced-motion: no-preference) {
  .hex-input {
    transition: border-color 200ms var(--menu-ease);
  }
}
</style>
