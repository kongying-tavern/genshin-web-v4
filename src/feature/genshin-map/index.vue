<script setup lang="ts">
import { getTile, isKnownMissingTile } from '@/api/services/assets/tile-resource'
import { useFilterStore, useIconStore, useSettingStore } from '@/stores'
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
const settings = useSettingStore()

const root = useTemplateRef('root')
const canvas = useTemplateRef('canvas')

onMounted(() => {
  const map = createGenshinMap({
    root: root.value!,
    canvas: canvas.value!,
    allowCameraOutsideTileset: import.meta.env.DEV,
    loadTile: getTile,
    isTileMissing: isKnownMissingTile,
  })
  const stop = watch(
    [
      () => props.tileset,
      () => filterStore.result,
      () => iconStore.textureUrl,
      () => iconStore.mapping,
      () => settings.get('map.showTile'),
      () => settings.get('map.showLayout'),
      () => settings.get('map.showTileIndex'),
      () => settings.get('map.showBounds'),
    ],
    ([tileset, markers, url, mapping, showTile, showLayout, showTileIndex, showBounds]) => {
      map.setScene({
        tileset,
        markers,
        atlas: url ? { url, mapping, maxStateBits: ICON_STATE.length } : null,
        debug: { showTile, showLayout, showTileIndex, showBounds },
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
