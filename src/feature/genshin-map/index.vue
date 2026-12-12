<script setup lang="ts">
import { useEventListener, usePreferredReducedMotion } from '@vueuse/core'
import { getTile, isKnownMissingTile } from '@/api/services/assets/tile-resource'
import { useFilterStore, useIconStore, useSettingStore } from '@/stores'
import { ICON_STATE } from '@/stores/icon'
import { MarkerPopup, SiderToolbar } from './components'
import { createGenshinMap } from './core/genshin-map'
import type { MarkerThin, ResolvedTileset } from './types'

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
const toolbar = useTemplateRef('toolbar')
const selection = shallowRef<MarkerThin | null>(null)
const anchor = shallowRef<[number, number]>([0, 0])
const motion = usePreferredReducedMotion()
let map: ReturnType<typeof createGenshinMap>

function dismissMarker() {
  map.clearSelection()
  canvas.value?.focus({ preventScroll: true })
}

function revealMarker(availableHeight: number) {
  if (!selection.value || !canvas.value) return
  // 旋转屏幕后的首帧，Deck 可能还在使用旧视口。按新画布尺寸计算要避让的距离。
  const { clientWidth, clientHeight } = canvas.value
  const { target, zoom } = map.camera.getSnapshot()
  const [x, y] = selection.value.pos
  const [ox, oy] = props.tileset.center
  const scale = 2 ** zoom
  const px = clientWidth / 2 + (x + ox - target[0]) * scale
  const py = clientHeight / 2 + (y + oy - target[1]) * scale
  const dx = px < 24 || px > clientWidth - 24 ? px - clientWidth / 2 : 0
  const dy = py < 24 || py > availableHeight - 32 ? py - availableHeight / 2 : 0
  if (!dx && !dy) return
  map.camera.flyTo(
    { target: [target[0] + dx / scale, target[1] + dy / scale], zoom },
    motion.value === 'reduce' ? 0 : 280,
  )
}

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
  map = createGenshinMap({
    root: root.value!,
    canvas: canvas.value!,
    allowCameraOutsideTileset: import.meta.env.DEV,
    loadTile: getTile,
    isTileMissing: isKnownMissingTile,
    onMarkerClick() {
      toolbar.value?.dismiss()
    },
    onMarkerPositionChange(screen) {
      anchor.value = screen
    },
    onMarkerSelectionChange(marker) {
      selection.value = marker
    },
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
    <canvas ref="canvas" tabindex="-1" />
    <SiderToolbar ref="toolbar">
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
    <MarkerPopup
      v-if="selection && !toolbar?.activeMenu"
      :key="selection.id"
      :marker="selection"
      :anchor="anchor"
      :area-code="areaCode || tileset.id"
      @dismiss="dismissMarker"
      @reveal="revealMarker"
    />
  </div>
</template>

<style scoped>
.map-root {
  container: genshin-map / size;
}
</style>
