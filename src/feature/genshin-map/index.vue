<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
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

// The soft keyboard can resize or pan the visual viewport without resizing the map.
const viewport = window.visualViewport
function updateMenuViewport() {
  const element = root.value
  if (!element || !viewport || viewport.scale !== 1) return

  const { top, bottom } = element.getBoundingClientRect()
  const topInset = Math.max(0, viewport.offsetTop - top)
  const bottomInset = Math.max(0, bottom - viewport.offsetTop - viewport.height)
  element.style.setProperty('--map-viewport-top', `${topInset}px`)
  element.style.setProperty('--map-viewport-bottom', `${bottomInset}px`)
  if (topInset + bottomInset > 1) {
    element.style.setProperty('--map-menu-panel-limit', '100%')
  } else {
    element.style.removeProperty('--map-menu-panel-limit')
  }
}

useEventListener(viewport, ['resize', 'scroll'], updateMenuViewport)
useEventListener(window, 'resize', updateMenuViewport)

onMounted(() => {
  updateMenuViewport()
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
  <div ref="root" class="map-root fixed inset-0 w-100dvw h-100dvh overflow-hidden bg-black">
    <canvas ref="canvas" />
    <SiderToolbar>
      <template #filter>
        <ItemFilter :area-code="areaCode || tileset.id" @update:area-code="areaCode = $event" />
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

<style scoped>
.map-root {
  container: genshin-map / size;
}
</style>
