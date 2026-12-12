import type { IconMapping } from '../layers/genshin-marker-layer'
import type { TileLayerDebugOptions } from '../layers/genshin-tile-layer'
import type { MarkerThin, ResolvedTileset } from '../types'

export interface MarkerAtlas {
  url: string
  mapping: IconMapping
  maxStateBits: number
}

export interface MapScene {
  tileset: ResolvedTileset
  markers: readonly MarkerThin[]
  atlas: MarkerAtlas | null
  debug?: TileLayerDebugOptions
}

interface LayerFactories<L> {
  tiles(tileset: ResolvedTileset, debug?: TileLayerDebugOptions): L
  markers(
    data: MarkerThin[],
    offset: [number, number],
    atlas: MarkerAtlas | null,
    hoverIndex: number,
    activeIndex: number,
  ): L
}

const sameAtlas = (a: MarkerAtlas | null, b: MarkerAtlas | null) =>
  a === b || (a?.url === b?.url && a?.mapping === b?.mapping && a?.maxStateBits === b?.maxStateBits)

const sameDebug = (a?: TileLayerDebugOptions, b?: TileLayerDebugOptions) =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.showTile === b.showTile &&
    a.showLayout === b.showLayout &&
    a.showTileIndex === b.showTileIndex &&
    a.showBounds === b.showBounds)

/** 输入视作不可变快照；同一张地图复用一个构建函数，使相同输入保持图层和数据引用。 */
export function createMapScene<L>(factories: LayerFactories<L>) {
  let previous: MapScene | undefined
  let layers: L[] = []
  let sorted: MarkerThin[] = []
  let previousHoverIndex = -1
  let activeIndex = -1

  return (scene: MapScene, hoverIndex = -1, activeMarkerId: string | null = null): L[] => {
    const tilesChanged =
      previous?.tileset !== scene.tileset || !sameDebug(previous?.debug, scene.debug)
    const dataChanged = previous?.markers !== scene.markers
    if (dataChanged) sorted = scene.markers.toSorted((a, b) => a.pos[1] - b.pos[1])
    // 拾取索引对应排序后的数组。悬停时直接复用选中索引，筛选重排后才按 ID 重新定位。
    const previousActiveIndex = activeIndex
    if (activeMarkerId === null) activeIndex = -1
    else if (sorted[activeIndex]?.id !== activeMarkerId) {
      activeIndex =
        sorted[hoverIndex]?.id === activeMarkerId
          ? hoverIndex
          : sorted.findIndex((marker) => marker.id === activeMarkerId)
    }
    const [x, y] = scene.tileset.center
    const markersChanged =
      !previous ||
      dataChanged ||
      previousHoverIndex !== hoverIndex ||
      previousActiveIndex !== activeIndex ||
      !sameAtlas(previous.atlas, scene.atlas) ||
      previous.tileset.center[0] !== x ||
      previous.tileset.center[1] !== y
    if (tilesChanged || markersChanged) {
      layers = [
        tilesChanged ? factories.tiles(scene.tileset, scene.debug) : layers[0],
        markersChanged
          ? factories.markers(sorted, scene.tileset.center, scene.atlas, hoverIndex, activeIndex)
          : layers[1],
      ]
    }
    previous = scene
    previousHoverIndex = hoverIndex
    return layers
  }
}
