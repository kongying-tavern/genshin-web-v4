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
  --section-gap: 0;
  --section-bottom: 6px;
}
.debug-card h2 {
  margin-bottom: 6px;
}
.debug-card > div + div {
  border-top: 1px solid var(--menu-line);
}
.debug-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
}
.debug-row label {
  flex: 1;
  padding-block: 10px;
  cursor: pointer;
}
.switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex: none;
  width: 44px;
  height: 26px;
  padding: 3px;
  border-radius: 13px;
  background: var(--gl-4);
  cursor: pointer;
}
.switch::before {
  content: '';
  position: absolute;
  inset: -9px 0;
}
.thumb {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 3px rgb(0 0 0 / 24%);
}
.switch[data-state='checked'] {
  background: var(--menu-accent);
}
.switch[data-state='checked'] .thumb {
  transform: translateX(18px);
}
.switch:disabled {
  opacity: 0.55;
  cursor: default;
}
@media (hover: hover) {
  .switch:enabled:hover {
    box-shadow: 0 0 0 4px var(--menu-tint);
  }
}
@media (prefers-reduced-motion: no-preference) {
  .thumb {
    transition:
      transform 320ms var(--menu-spring),
      scale 180ms var(--menu-ease);
  }
  .switch:enabled:active .thumb {
    scale: 1.14 0.9;
  }
}
</style>
