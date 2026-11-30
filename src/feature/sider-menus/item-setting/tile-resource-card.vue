<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { TILE_MAX_ZOOM, TILE_MIN_ZOOM } from '@/feature/genshin-map/core/tile-grid'
import { useTileResources } from '@/feature/genshin-map/use-tile-resources'
import { useTileCatalog } from '@/stores/config/tile-catalog'
import TileLevelBar from './tile-level-bar.vue'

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
const bytes = computed(() => levels.value.reduce((sum, level) => sum + level.bytes, 0))
const percent = computed(() => (total.value ? Math.floor((loaded.value / total.value) * 100) : 0))
const pending = computed(() => loadingCatalog.value || scanning.value)
const known = computed(
  () => !!selectedCode.value && !pending.value && !unavailable.value && !catalogError.value,
)
const emptyLevels = Array.from({ length: TILE_MAX_ZOOM - TILE_MIN_ZOOM + 1 }, (_, i) => ({
  z: TILE_MIN_ZOOM + i,
  scanState: undefined,
  loaded: 0,
  total: 0,
  bytes: 0,
}))
const rows = computed(() => (levels.value.length ? levels.value : emptyLevels))
const complete = computed(() => total.value > 0 && loaded.value === total.value)
const numbers = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }))
const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
function formatTotal(count: number, confirmed: boolean) {
  if (!levels.value.length) return '—'
  const formatted = numbers.value.format(count)
  return confirmed ? formatted : t('sider.tiles.estimated', { count: formatted })
}
function formatBytes(size: number) {
  let unit = 0
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit++
  }
  return `${numbers.value.format(size)} ${units[unit]}`
}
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
  if (running.value) return cancel()
  return preload({
    title: t('sider.tiles.preloadTask', { code: selectedCode.value }),
    writeFailed: t('sider.tiles.writeFailed'),
    loadFailed: (count) => t('sider.tiles.failed', { count: numbers.value.format(count) }),
  })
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

    <label class="tile-scope">
      <span>{{ t('sider.tiles.code') }}</span>
      <span v-if="loadingCatalog" class="scope-skeleton skeleton" aria-hidden="true" />
      <select v-else v-model="selectedCode" :disabled="!scopes.size || !!catalogError">
        <option v-if="!scopes.size" value="">—</option>
        <option v-for="scope in scopes.values()" :key="scope.code" :value="scope.code">
          {{ scope.code }}
        </option>
      </select>
    </label>

    <div class="tile-chart" :aria-busy="loadingCatalog">
      <div class="chart-labels">
        <span>{{ t('sider.tiles.level') }}</span>
        <span>{{ t('sider.tiles.coverage') }}</span>
        <span>{{ t('sider.tiles.storage') }}</span>
      </div>
      <div
        v-for="(level, i) in rows"
        :key="level.z"
        class="level-row"
        :aria-busy="level.scanState === 'scanning'"
      >
        <span class="level-zoom">Z{{ level.z }}</span>
        <span class="level-count" :class="{ skeleton: loadingCatalog }">
          {{ level.scanState === 'ready' ? numbers.format(level.loaded) : '—' }} /
          {{ formatTotal(level.total, level.scanState === 'ready') }}
        </span>
        <span
          class="level-bytes"
          :class="{ skeleton: loadingCatalog || level.scanState === 'scanning' }"
          >{{ level.scanState === 'ready' ? formatBytes(level.bytes) : '—' }}</span
        >
        <TileLevelBar
          class="level-bar"
          :class="{ skeleton: loadingCatalog || level.scanState === 'scanning' }"
          :index="i"
          :level-count="rows.length"
          :loaded="level.scanState === 'ready' ? level.loaded : undefined"
          :total="level.total"
          :label="t('sider.tiles.zoom', { z: level.z })"
          :aria-hidden="!levels.length || undefined"
        />
      </div>
    </div>

    <footer class="tile-summary" :aria-busy="pending">
      <span>{{ t('sider.tiles.basemapStorage') }}</span>
      <strong class="summary-bytes" :class="{ skeleton: pending }">{{
        known ? formatBytes(bytes) : '—'
      }}</strong>
      <span class="summary-count" :class="{ skeleton: loadingCatalog }">{{
        t('sider.tiles.cached', {
          loaded: known ? numbers.format(loaded) : '—',
          total: formatTotal(total, known),
        })
      }}</span>
      <span class="summary-percent" :class="{ skeleton: pending }">{{
        known ? `${percent}%` : '—'
      }}</span>
    </footer>
    <p role="status" class="tile-status">{{ status }}</p>
  </section>
</template>

<style scoped>
.tile-card {
  display: grid;
  container-type: inline-size;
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
.tile-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.tile-header h2 {
  font-size: 15px;
  font-weight: 650;
}
@container (max-width: 15rem) {
  .tile-header {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    min-height: 36px;
  }
  .tile-header h2 {
    line-height: 18px;
  }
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
  height: 30px;
  padding: 5px;
  background: var(--gl-0);
  text-overflow: ellipsis;
}
.scope-skeleton {
  height: 30px;
}
.tile-chart {
  display: grid;
  grid-template-columns: 1fr auto minmax(5.5em, auto);
  gap: 8px;
  padding: 10px 12px;
  border-radius: 6px;
  background: var(--gl-1);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.chart-labels,
.level-row {
  display: grid;
  grid-template-columns: subgrid;
  grid-column: 1 / -1;
  align-items: center;
  text-align: end;
}
.chart-labels {
  color: var(--gl-6);
}
.chart-labels :first-child,
.level-zoom {
  text-align: start;
}
.level-row {
  row-gap: 3px;
  line-height: 16px;
}
.level-zoom {
  font-weight: 600;
}
.level-bar {
  grid-column: 1 / -1;
}
.tile-summary {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: baseline;
  gap: 2px 8px;
  color: var(--gl-7);
  font-variant-numeric: tabular-nums;
}
.summary-bytes,
.summary-percent {
  text-align: end;
}
.summary-bytes {
  color: var(--color-brand-8);
  font-size: 15px;
}
.summary-count,
.summary-percent,
.tile-status {
  color: var(--gl-6);
  font-size: 12px;
}
.tile-status {
  min-height: 2lh;
}
.skeleton {
  border-radius: 4px;
  background: var(--gl-2);
  color: transparent;
  user-select: none;
}
.level-bar.skeleton {
  mask-image: none;
}
.level-count.skeleton,
.level-bytes.skeleton,
.summary-bytes.skeleton {
  width: 4em;
  justify-self: end;
}
.summary-percent.skeleton {
  width: 3em;
  justify-self: end;
}
.summary-count.skeleton {
  width: min(100%, 9em);
  justify-self: start;
}
@media (prefers-reduced-motion: no-preference) {
  .skeleton {
    animation: tile-pulse 1.4s ease-in-out infinite alternate;
  }
  @keyframes tile-pulse {
    to {
      opacity: 0.45;
    }
  }
}
</style>
