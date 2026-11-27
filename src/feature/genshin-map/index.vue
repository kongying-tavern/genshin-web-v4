<script setup lang="ts">
import { getTile, isKnownMissingTile } from '@/api/services/assets/tile-resource'
import { useFilterStore, useIconStore } from '@/stores'
import { ICON_STATE } from '@/stores/icon'
import { SiderToolbar } from './components'
import { createGenshinMap } from './core/genshin-map'
import type { ResolvedTileset } from './types'

const ItemFilter = defineAsyncComponent(() => import('@/feature/sider-menus/item-filter/index.vue'))
const ItemLocale = defineAsyncComponent(() => import('@/feature/sider-menus/item-locale/index.vue'))
const ItemSetting = defineAsyncComponent(
  () => import('@/feature/sider-menus/item-setting/index.vue'),
)

const props = defineProps<{
  tileset: ResolvedTileset
}>()

const areaCode = defineModel<string | undefined>('areaCode', {
  required: false,
  default: '',
})

const filterStore = useFilterStore()
const iconStore = useIconStore()

const root = useTemplateRef('root')
const canvas = useTemplateRef('canvas')
const debug = import.meta.env.DEV
  ? { showTile: true, showBounds: true, showLayout: true, showTileIndex: true }
  : undefined

onMounted(() => {
  const map = createGenshinMap({
    root: root.value!,
    canvas: canvas.value!,
    loadTile: getTile,
    isTileMissing: isKnownMissingTile,
  })
  const stop = watch(
    [
      () => props.tileset,
      () => filterStore.result,
      () => iconStore.textureUrl,
      () => iconStore.mapping,
    ],
    ([tileset, markers, url, mapping]) => {
      map.setScene({
        tileset,
        markers,
        atlas: url ? { url, mapping, maxStateBits: ICON_STATE.length } : null,
        debug,
      })
    },
    { immediate: true },
  )
  onBeforeUnmount(() => {
    stop()
    map.dispose()
  })
})
</script>

<template>
  <div ref="root" class="fixed w-100dvw h-100dvh overflow-hidden bg-black truncate">
    <canvas ref="canvas" />
    <SiderToolbar>
      <template #filter>
        <ItemFilter v-model:area-code="areaCode" />
      </template>
      <template #locale>
        <ItemLocale />
      </template>
      <template #setting>
        <ItemSetting :current-tile-code="tileset.pathId" />
      </template>
    </SiderToolbar>
  </div>
</template>
