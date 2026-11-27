<script setup lang="ts">
import { SwitchRoot, SwitchThumb } from 'reka-ui'
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSettingStore } from '@/stores/setting'

const settings = useSettingStore()
const { t } = useI18n({ useScope: 'global' })
const headingId = useId()
const options = [
  { key: 'map.showTile', label: 'sider.debug.tiles' },
  { key: 'map.showLayout', label: 'sider.debug.grid' },
  { key: 'map.showTileIndex', label: 'sider.debug.indices' },
  { key: 'map.showBounds', label: 'sider.debug.bounds' },
] as const
</script>

<template>
  <section class="debug-card" :aria-labelledby="headingId">
    <h2 :id="headingId">{{ t('sider.debug.title') }}</h2>
    <div v-for="{ key, label } in options" :key="key">
      <div class="debug-row">
        <label :id="`${headingId}-${key}-label`" :for="`${headingId}-${key}`">{{ t(label) }}</label>
        <button
          v-if="settings.canEdit(key) && !settings.isInherited(key)"
          type="button"
          class="reset"
          :aria-describedby="`${headingId}-${key}-label`"
          @click="settings.reset(key)"
        >
          {{ t(settings.ownerId === 'device' ? 'sider.debug.reset' : 'sider.debug.inherit') }}
        </button>
        <SwitchRoot
          :id="`${headingId}-${key}`"
          class="switch"
          :aria-labelledby="`${headingId}-${key}-label`"
          :model-value="settings.get(key)"
          :disabled="!settings.canEdit(key)"
          @update:model-value="settings.set(key, $event)"
        >
          <SwitchThumb class="thumb" />
        </SwitchRoot>
      </div>
      <p v-if="settings.errorFor(key)" role="status" class="text-xs">
        {{ settings.errorFor(key) }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.debug-card {
  display: grid;
  gap: 8px;
  margin: 12px 8px 0;
  padding: 14px;
  border: 1px solid var(--gl-2);
  border-radius: 10px;
  background: var(--gl-0);
  color: var(--gl-8);
  font-size: 13px;
  white-space: normal;
}
.debug-card h2 {
  font-size: 15px;
  font-weight: 650;
}
.debug-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 28px;
}
.debug-row label {
  flex: 1;
  cursor: pointer;
}
.reset {
  font-size: 12px;
  color: var(--gl-7);
  cursor: pointer;
}
.reset:hover {
  text-decoration: underline;
}
.switch {
  display: inline-flex;
  align-items: center;
  flex: none;
  width: 36px;
  height: 22px;
  padding: 2px;
  border: 1px solid var(--gl-5);
  border-radius: 12px;
  background: var(--gl-1);
  cursor: pointer;
}
.thumb {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--gl-7);
}
.switch[data-state='checked'] {
  justify-content: flex-end;
  background: var(--color-brand-6);
  border-color: var(--color-brand-6);
}
.switch[data-state='checked'] .thumb {
  background: var(--gl-0);
}
.switch:disabled {
  opacity: 0.55;
  cursor: default;
}
.debug-row button:focus-visible {
  outline: 2px solid var(--color-brand-6);
  outline-offset: 2px;
}
</style>
