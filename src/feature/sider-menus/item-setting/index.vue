<script setup lang="ts">
import { RadioGroupItem, RadioGroupRoot } from 'reka-ui'
import { computed, inject, onBeforeUnmount, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSettingStore } from '@/stores/setting'
import MapDebugCard from './map-debug-card.vue'
import { OklchColorPicker } from './oklch-color-picker'
import TileResourceCard from './tile-resource-card.vue'
import { brandPreviewKey } from './use-appearance'

defineProps<{ currentTileCode: string }>()

const settings = useSettingStore()
const { t } = useI18n({ useScope: 'global' })
const inheritedLabel = computed(() =>
  t(settings.ownerId === 'device' ? 'sider.appearance.reset' : 'sider.appearance.inherit'),
)
const brandResetLabel = computed(() =>
  settings.isInherited('app.brandColor')
    ? t(settings.ownerId === 'device' ? 'sider.appearance.default' : 'sider.appearance.inherited')
    : inheritedLabel.value,
)
const themeOptions = ['inherit', 'auto', 'light', 'dark'] as const
const theme = computed(() => (settings.isInherited('app.theme') ? 'inherit' : settings.theme))

function selectTheme(value: unknown) {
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
  <div class="grid flex-none gap-3 text-[13px]">
    <section class="settings-card">
      <div class="setting-heading">
        <h2>{{ t('sider.appearance.theme') }}</h2>
        <span v-if="theme === 'inherit'">{{ t(`sider.appearance.${settings.theme}`) }}</span>
      </div>
      <RadioGroupRoot
        class="theme-picker"
        :aria-label="t('sider.appearance.theme')"
        :model-value="theme"
        :style="{ '--index': themeOptions.indexOf(theme) }"
        :disabled="!settings.canEdit('app.theme')"
        @update:model-value="selectTheme"
      >
        <RadioGroupItem v-for="option in themeOptions" :key="option" :value="option">
          {{ option === 'inherit' ? inheritedLabel : t(`sider.appearance.${option}`) }}
        </RadioGroupItem>
      </RadioGroupRoot>
      <p v-if="settings.errorFor('app.theme')" class="text-xs" role="status">
        {{ settings.errorFor('app.theme') }}
      </p>
      <div class="setting-heading">
        <h2>{{ t('sider.appearance.color') }}</h2>
        <button
          type="button"
          class="reset"
          :disabled="!canEditBrand || settings.isInherited('app.brandColor')"
          @click="resetBrand"
        >
          {{ brandResetLabel }}
        </button>
      </div>
      <OklchColorPicker
        :key="settings.ownerId"
        :inert="!canEditBrand"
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
      <p v-if="settings.errorFor('app.brandColor')" class="text-xs" role="status">
        {{ settings.errorFor('app.brandColor') }}
      </p>
    </section>
    <TileResourceCard class="settings-card" :current-tile-code="currentTileCode" />
    <MapDebugCard class="settings-card" />
  </div>
</template>

<style scoped>
.settings-card {
  display: grid;
  min-inline-size: 0;
  container-type: inline-size;
  gap: var(--section-gap, 10px);
  padding: 14px 14px var(--section-bottom, 14px);
  border-radius: 14px;
  background: var(--menu-surface);
  box-shadow: 0 1px 3px rgb(20 27 41 / 6%);
}
.settings-card :deep(h2) {
  font-size: 15px;
  font-weight: 650;
}
.settings-card :deep(.reset) {
  color: var(--menu-accent);
  font-size: 12px;
  min-height: 40px;
  cursor: pointer;
}
.settings-card :deep(.reset:disabled) {
  color: var(--menu-muted);
  cursor: default;
}
.settings-card :deep(.reset:enabled:hover) {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.settings-card :deep(:focus-visible) {
  outline: 2px solid var(--menu-accent);
  outline-offset: 2px;
}
.setting-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.setting-heading span {
  color: var(--menu-muted);
  font-size: 12px;
}
.setting-heading:has(.reset) {
  margin-block: -5px;
}
.theme-picker {
  position: relative;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-auto-rows: 1fr;
  padding: 3px;
  background: var(--menu-paper);
  border-radius: 12px;
}
.theme-picker::before {
  content: '';
  position: absolute;
  inset: 3px auto 3px 3px;
  width: calc((100% - 6px) / 4);
  border-radius: 9px;
  background: var(--menu-surface);
  box-shadow: 0 1px 4px rgb(20 27 41 / 14%);
  transform: translateX(calc(var(--index) * 100%));
}
.theme-picker :deep([role='radio']) {
  position: relative;
  min-height: 42px;
  border-radius: 9px;
  color: var(--menu-muted);
  font-size: 13px;
  line-height: 1.3;
  cursor: pointer;
}
.theme-picker :deep([aria-checked='true']) {
  color: var(--menu-accent);
  font-weight: 650;
}
.theme-picker[data-disabled] {
  opacity: 0.6;
  pointer-events: none;
}
@container (width < 19rem) {
  .theme-picker {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .theme-picker::before {
    width: calc(50% - 3px);
    bottom: 50%;
    transform: translate(
      calc(mod(var(--index), 2) * 100%),
      calc(round(down, var(--index) / 2, 1) * 100%)
    );
  }
}
@media (hover: hover) {
  .theme-picker :deep([aria-checked='false']:hover) {
    color: var(--menu-ink);
  }
}
@media (prefers-reduced-motion: no-preference) {
  .theme-picker::before {
    transition: transform 340ms var(--menu-spring);
  }
  .settings-card :deep(button) {
    transition:
      color 180ms var(--menu-ease),
      background-color 180ms var(--menu-ease),
      box-shadow 180ms var(--menu-ease),
      scale 240ms var(--menu-spring);
  }
  .settings-card :deep(button:enabled:active) {
    scale: 0.95;
    transition-duration: 90ms;
  }
}
</style>
