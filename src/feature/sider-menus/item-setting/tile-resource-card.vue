<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTileResources } from '@/feature/genshin-map/use-tile-resources'
import { useTileCatalog } from '@/stores/config/tile-catalog'

const props = defineProps<{ currentTileCode: string }>()
const { t, locale } = useI18n({ useScope: 'global' })
const headingId = useId()
const { scopes, loading: loadingCatalog, error: catalogError, reload } = useTileCatalog()
const chosenCode = ref('')
const selectedCode = computed({
  get: () => {
    if (scopes.value.has(chosenCode.value)) return chosenCode.value
    if (scopes.value.has(props.currentTileCode)) return props.currentTileCode
    return scopes.value.keys().next().value ?? ''
  },
  set: (code: string) => {
    chosenCode.value = code
  },
})
const { levels, scanning, unavailable, running, failed, writeFailed, preload, cancel } =
  useTileResources(() => scopes.value.get(selectedCode.value))

const total = computed(() => levels.value.reduce((sum, level) => sum + level.total, 0))
const loaded = computed(() => levels.value.reduce((sum, level) => sum + level.loaded, 0))
const percent = computed(() => (total.value ? Math.floor((loaded.value / total.value) * 100) : 0))
const known = computed(
  () => !unavailable.value && !scanning.value && !loadingCatalog.value && !catalogError.value,
)
const complete = computed(() => total.value > 0 && loaded.value === total.value)
const numbers = computed(() => new Intl.NumberFormat(locale.value))
const actionLabel = computed(() => {
  if (catalogError.value) return t('sider.tiles.retryCatalog')
  if (running.value) return t('sider.tiles.cancel')
  if (writeFailed.value && !complete.value) return t('sider.tiles.retryPreload')
  if (failed.value && !complete.value) return t('sider.tiles.retry')
  return t('sider.tiles.preload')
})
const status = computed(() => {
  if (loadingCatalog.value) return t('sider.tiles.loadingCatalog')
  if (catalogError.value) return t('sider.tiles.catalogError')
  if (!scopes.value.size) return t('sider.tiles.emptyCatalog')
  if (unavailable.value) return t('sider.tiles.unavailable')
  if (scanning.value) return t('sider.tiles.scanning')
  if (running.value) return t('sider.tiles.running')
  if (complete.value) return t('sider.tiles.complete')
  if (writeFailed.value) return t('sider.tiles.writeFailed')
  if (failed.value) return t('sider.tiles.failed', { count: numbers.value.format(failed.value) })
  if (!total.value) return t('sider.tiles.empty')
  return ''
})

function onAction() {
  if (catalogError.value) {
    // 目录请求的错误由 catalogError 呈现。
    return reload().catch(() => {})
  }
  return running.value ? cancel() : preload()
}
</script>

<template>
  <section class="tile-card" :aria-labelledby="headingId">
    <header class="tile-header">
      <h2 :id="headingId">{{ t('sider.tiles.title') }}</h2>
      <button
        class="tile-action"
        type="button"
        :disabled="loadingCatalog || (!catalogError && !running && (!known || !total || complete))"
        @click="onAction"
      >
        {{ actionLabel }}
      </button>
    </header>

    <label v-if="scopes.size" class="tile-scope">
      <span>{{ t('sider.tiles.code') }}</span>
      <select v-model="selectedCode" :disabled="loadingCatalog || !!catalogError">
        <option v-for="scope in scopes.values()" :key="scope.code" :value="scope.code">
          {{ scope.code }}
        </option>
      </select>
    </label>

    <div v-if="levels.length" class="tile-pyramid">
      <div class="pyramid-legend">
        <span>{{ t('sider.tiles.level') }}</span>
        <span>{{ t('sider.tiles.coverage') }}</span>
      </div>
      <div v-for="(level, i) in levels" :key="level.z" class="pyramid-row">
        <span class="zoom">Z{{ level.z }}</span>
        <div
          class="pyramid-tier"
          role="progressbar"
          :aria-label="t('sider.tiles.zoom', { z: level.z })"
          :aria-valuemin="0"
          :aria-valuemax="level.total"
          :aria-valuenow="known ? level.loaded : undefined"
          :style="{
            'width': `${(100 * (i + 1)) / levels.length}%`,
            '--inset': `${50 / (i + 1)}%`,
            '--fill': `${known && level.total ? (100 * level.loaded) / level.total : 0}%`,
          }"
        />
        <span class="pyramid-count">
          {{ known ? numbers.format(level.loaded) : '—' }} / {{ numbers.format(level.total) }}
        </span>
      </div>
    </div>

    <footer v-if="known && total" class="tile-summary">
      <span>{{
        t('sider.tiles.cached', { loaded: numbers.format(loaded), total: numbers.format(total) })
      }}</span>
      <strong>{{ percent }}%</strong>
    </footer>
    <p role="status" class="tile-status">{{ status }}</p>
  </section>
</template>

<style scoped>
.tile-card {
  display: grid;
  gap: 12px;
  margin: 12px 8px 0;
  padding: 14px;
  border: 1px solid var(--gl-2);
  border-radius: 10px;
  background: var(--gl-0);
  color: var(--gl-8);
  font-size: 13px;
  white-space: normal;
}
.tile-header,
.tile-summary,
.pyramid-legend {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.tile-header {
  flex-wrap: wrap;
}
.tile-header h2 {
  font-size: 15px;
  font-weight: 650;
}
.tile-action,
.tile-scope select {
  border: 1px solid var(--gl-2);
  border-radius: 6px;
  color: var(--gl-8);
  font: inherit;
}
.tile-action {
  padding: 5px 12px;
  background: var(--color-brand-1);
  color: var(--color-brand-8);
  font-weight: 600;
  cursor: pointer;
}
.tile-action:enabled:hover {
  background: var(--color-brand-2);
}
.tile-action:disabled {
  background: var(--gl-1);
  color: var(--gl-6);
  cursor: default;
}
.tile-action:focus-visible,
.tile-scope select:focus-visible {
  outline: 2px solid var(--color-brand-6);
  outline-offset: 2px;
}
.tile-scope {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 10px;
}
.tile-scope select {
  width: 100%;
  padding: 5px;
  background: var(--gl-0);
  text-overflow: ellipsis;
}
.tile-pyramid {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 3px 10px;
  padding: 10px;
  border-radius: 6px;
  background: var(--gl-1);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.pyramid-legend {
  grid-column: 1 / -1;
  margin-bottom: 4px;
  color: var(--gl-6);
}
.pyramid-row {
  display: grid;
  grid-template-columns: subgrid;
  grid-column: 1 / -1;
  align-items: center;
}
.pyramid-tier {
  justify-self: center;
  height: 18px;
  clip-path: polygon(var(--inset) 0, calc(100% - var(--inset)) 0, 100% 100%, 0 100%);
  background: linear-gradient(to right, var(--color-brand-6) var(--fill), var(--gl-3) var(--fill));
}
.pyramid-count {
  text-align: end;
}
.tile-summary {
  color: var(--gl-7);
  font-variant-numeric: tabular-nums;
}
.tile-summary strong {
  color: var(--color-brand-8);
}
.tile-status {
  color: var(--gl-7);
  font-size: 12px;
}
.tile-status:empty {
  display: none;
}
</style>
