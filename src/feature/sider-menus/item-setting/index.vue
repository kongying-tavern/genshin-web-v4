<script setup lang="ts">
import { computed, inject, onBeforeUnmount, shallowRef, watch } from 'vue'
import { useSettingStore } from '@/stores/setting'
import WinuiSegmented from '@/ui/winui/winui-segmented.vue'
import MapDebugCard from './map-debug-card.vue'
import { OklchColorPicker } from './oklch-color-picker'
import TileResourceCard from './tile-resource-card.vue'
import { brandPreviewKey } from './use-appearance'

defineProps<{ currentTileCode: string }>()

const settings = useSettingStore()
const inheritedLabel = computed(() =>
  settings.ownerId === 'device' ? '使用默认值' : '使用设备设置',
)
const themeNames = { auto: '跟随系统', light: '浅色', dark: '深色' } as const
const themeOptions = computed(() => [
  { label: inheritedLabel.value, value: 'inherit' },
  { label: themeNames.auto, value: 'auto' },
  { label: themeNames.light, value: 'light' },
  { label: themeNames.dark, value: 'dark' },
])

function selectTheme(value: string) {
  if (value === 'inherit') return settings.reset('app.theme')
  if (value === 'auto' || value === 'light' || value === 'dark') {
    return settings.set('app.theme', value)
  }
}

const canEditBrand = computed(() => settings.canEdit('app.brandColor'))
const preview = inject(brandPreviewKey, shallowRef<typeof settings.brandColor>())
const brand = computed(() => preview.value ?? settings.brandColor)

let edit:
  | {
      owner: typeof settings.ownerId
      revision: NonNullable<ReturnType<typeof settings.revisionFor>>
    }
  | undefined

function beginBrand() {
  const revision = settings.revisionFor('app.brandColor')
  if (!canEditBrand.value || revision === undefined) return
  edit = { owner: settings.ownerId, revision }
  preview.value = { ...brand.value }
}

function previewChannel(channel: keyof typeof settings.brandColor, value: number) {
  if (edit?.owner === settings.ownerId) preview.value = { ...brand.value, [channel]: value }
}

function clearPreview() {
  edit = undefined
  preview.value = undefined
}

async function commitBrand() {
  const currentPreview = preview.value
  if (edit?.owner !== settings.ownerId || !currentPreview) return
  const { revision } = edit
  edit = undefined
  await settings.set('app.brandColor', currentPreview, revision)
  if (preview.value === currentPreview) clearPreview()
}

function resetBrand() {
  clearPreview()
  return settings.reset('app.brandColor')
}

watch([() => settings.ownerId, canEditBrand], clearPreview, { flush: 'sync' })
onBeforeUnmount(clearPreview)
</script>

<template>
  <div class="settings-content min-h-0 overflow-y-auto pb-2">
    <div class="flex items-center justify-between mx-2">
      <span>主题色</span>
      <button
        type="button"
        class="text-xs text-[--gl-6] hover:text-[--gl-8] active:opacity-70 transition-colors"
        :disabled="!canEditBrand || settings.isInherited('app.brandColor')"
        @click="resetBrand"
      >
        {{ settings.isInherited('app.brandColor') ? '已' : '' }}{{ inheritedLabel }}
      </button>
    </div>
    <div class="m-2" :inert="!canEditBrand">
      <OklchColorPicker
        :key="settings.ownerId"
        :l="brand.l"
        :c="brand.c"
        :h="brand.h"
        @begin="beginBrand"
        @update:l="previewChannel('l', $event)"
        @update:c="previewChannel('c', $event)"
        @update:h="previewChannel('h', $event)"
        @commit="commitBrand"
        @cancel="clearPreview"
      />
    </div>
    <p v-if="settings.errorFor('app.brandColor')" class="mx-2 text-xs" role="status">
      {{ settings.errorFor('app.brandColor') }}
    </p>
    <div class="mx-2">
      颜色模式<span v-if="settings.isInherited('app.theme')"
        >（{{ themeNames[settings.theme] }}）</span
      >
    </div>
    <WinuiSegmented
      class="m-2"
      :model-value="settings.isInherited('app.theme') ? 'inherit' : settings.theme"
      :options="themeOptions"
      :disabled="!settings.canEdit('app.theme')"
      @update:model-value="selectTheme"
    />
    <p v-if="settings.errorFor('app.theme')" class="mx-2 text-xs" role="status">
      {{ settings.errorFor('app.theme') }}
    </p>
    <TileResourceCard :current-tile-code="currentTileCode" />
    <MapDebugCard />
  </div>
</template>

<style scoped>
@media (max-width: 36rem) {
  /* 避开固定在视口右下角的任务列表按钮。 */
  .settings-content {
    margin-bottom: calc(4rem + env(safe-area-inset-bottom));
  }
}
</style>
