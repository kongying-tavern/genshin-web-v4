import {
  CompositeLayer,
  TileLayer,
  _Tileset2D,
  BitmapLayer,
  LineLayer,
  PolygonLayer,
  TextLayer,
} from 'deck.gl'
import type { Layer, UpdateParameters } from 'deck.gl'
import {
  getTileExtent,
  getTileLevel,
  getTileQuery,
  getTileSpacing,
  iterateTileIndices,
  TILE_MAX_ZOOM,
  TILE_MIN_ZOOM,
  TILE_PIXEL_SIZE,
  type TileExtent,
} from '../../core/tile-grid'
import type { ResolvedTileset, TileLoader } from '../../types'

export interface TileLayerDebugOptions {
  /** 是否显示 tile */
  showTile?: boolean
  /** 是否显示 tile 索引信息 */
  showTileIndex?: boolean
  /** 是否显示 tile 布局网格 */
  showLayout?: boolean
  /** 是否显示 tile-layer 边界 */
  showBounds?: boolean
}

export interface GenshinTileLayerProps {
  data: ResolvedTileset
  loadTile: TileLoader
  debug?: TileLayerDebugOptions
}

interface TileData {
  byteLength: number
  image: ImageBitmap
}

// deck.gl 为缓存中的每个 tile 保留同一个 index 对象，淘汰时可一同回收。
const interruptedTiles = new WeakSet<Parameters<_Tileset2D['getTileId']>[0]>()

class GenshinTileset extends _Tileset2D {
  override update(...args: Parameters<_Tileset2D['update']>) {
    const previous = this.selectedTiles
    const frame = super.update(...args)
    const selected = this.selectedTiles
    if (!selected || selected === previous) return frame

    // 即使未达到并发上限，也应在离开视口时取消请求，让立即回拖使用新的 signal。
    for (const tile of previous ?? []) {
      if (!tile.isSelected && !tile.isVisible && tile.isLoading) tile.abort()
    }

    // deck.gl 会把未由自身 signal 触发的中断也记为已完成。重新进入视口时再请求一次。
    let retry = false
    for (const tile of selected) {
      if (
        tile.isLoaded &&
        !tile.content &&
        interruptedTiles.has(tile.index) &&
        !previous?.includes(tile)
      ) {
        interruptedTiles.delete(tile.index)
        tile.setNeedsReload()
        retry = true
      }
    }
    return retry ? super.update(...args) : frame
  }
}

/** 与 deck.gl TileLayer 一致的 effective z（clamp 到 min/maxZoom） */
const getEffectiveTileZoom = (viewportZoom: number): number => {
  let z = Math.ceil(viewportZoom)
  if (z < TILE_MIN_ZOOM) z = TILE_MIN_ZOOM
  if (z > TILE_MAX_ZOOM) z = TILE_MAX_ZOOM
  return z
}

interface GridLayoutLine {
  sourcePosition: [number, number]
  targetPosition: [number, number]
}

/** 生成布局网格线段（覆盖 extent，对齐 tile 边界） */
const buildGridLayout = (extent: TileExtent, z: number): GridLayoutLine[] => {
  const spacing = getTileSpacing(z)
  const { minX, minY, endX, endY } = getTileLevel(extent, z)
  const xStart = minX * spacing
  const xEnd = endX * spacing
  const yStart = minY * spacing
  const yEnd = endY * spacing
  const lines: GridLayoutLine[] = []
  for (let tx = minX; tx <= endX; tx++) {
    const x = tx * spacing
    lines.push({ sourcePosition: [x, yStart], targetPosition: [x, yEnd] })
  }
  for (let ty = minY; ty <= endY; ty++) {
    const y = ty * spacing
    lines.push({ sourcePosition: [xStart, y], targetPosition: [xEnd, y] })
  }
  return lines
}

interface TileLabel {
  position: [number, number]
  text: string
}

/** 生成每个 tile 的索引标签（位于 tile 中心） */
const buildTileLabels = (extent: TileExtent, z: number): TileLabel[] => {
  const spacing = getTileSpacing(z)
  const labels: TileLabel[] = []
  for (const { x, y } of iterateTileIndices(getTileLevel(extent, z))) {
    labels.push({
      position: [(x + 0.5) * spacing, (y + 0.5) * spacing],
      text: `${x},${y},${z}`,
    })
  }
  return labels
}

const createTileLayer = (
  id: string,
  tileset: ResolvedTileset,
  visible: boolean,
  loadTile: TileLoader,
) => {
  const tileLayer = new TileLayer<TileData | null>({
    id: `${id}-${encodeURIComponent(tileset.pathId)}/${encodeURIComponent(tileset.extension)}`,
    data: null,
    visible,
    minZoom: TILE_MIN_ZOOM,
    maxZoom: TILE_MAX_ZOOM,
    tileSize: TILE_PIXEL_SIZE,
    extent: getTileExtent(tileset),
    refinementStrategy: 'best-available',
    TilesetClass: GenshinTileset,
    maxCacheByteSize: 512 * 2 ** 20,
    maxRequests: 64,
    getTileData: async ({ index, signal }) => {
      signal?.throwIfAborted()
      try {
        const bmp = await loadTile(getTileQuery(tileset, index), signal)
        if (signal?.aborted) {
          bmp.close()
          signal.throwIfAborted()
        }
        return {
          byteLength: bmp.width * bmp.height * 4,
          image: bmp,
        }
      } catch (err) {
        signal?.throwIfAborted()
        if (err instanceof TypeError || (err instanceof Error && err.name === 'AbortError')) {
          interruptedTiles.add(index)
        }
        return null
      }
    },
    onTileUnload: (tile) => tile.content?.image.close(),
    renderSubLayers: ({ id, data, tile }) => {
      if (!data || typeof data === 'string') {
        return null
      }
      const {
        0: { 0: xmin, 1: ymin },
        1: { 0: xmax, 1: ymax },
      } = tile.boundingBox
      return new BitmapLayer({
        id,
        image: data.image,
        bounds: [xmin, ymax, xmax, ymin],
      })
    },
  })

  return tileLayer
}

export class GenshinTileLayer extends CompositeLayer<GenshinTileLayerProps> {
  static layerName = 'GenshinTileLayer'

  override shouldUpdateState({ changeFlags, context }: UpdateParameters<this>): boolean {
    if (changeFlags.propsOrDataChanged) return true
    const { debug } = this.props
    return Boolean(
      changeFlags.viewportChanged &&
      (debug?.showLayout || debug?.showTileIndex) &&
      this.state.debugZoom !== getEffectiveTileZoom(context.viewport.zoom),
    )
  }

  override renderLayers() {
    const { data, visible, debug, loadTile, id } = this.props
    const layers: Layer[] =
      !debug || debug.showTile ? [createTileLayer(id, data, visible, loadTile)] : []

    if (debug) {
      const extent = getTileExtent(data)
      const z = getEffectiveTileZoom(this.context.viewport.zoom)
      this.state.debugZoom = z

      if (debug.showLayout) {
        layers.push(
          new LineLayer<GridLayoutLine>({
            id: `${id}-layout`,
            visible,
            data: buildGridLayout(extent, z),
            getSourcePosition: (d) => d.sourcePosition,
            getTargetPosition: (d) => d.targetPosition,
            getColor: [0, 255, 255],
            widthUnits: 'pixels',
            widthScale: 1,
            widthMinPixels: 1,
          }),
        )
      }

      if (debug.showBounds) {
        const [minX, minY, maxX, maxY] = extent
        const ring: [number, number][] = [
          [minX, minY],
          [maxX, minY],
          [maxX, maxY],
          [minX, maxY],
        ]
        layers.push(
          new PolygonLayer<[number, number][]>({
            id: `${id}-bounds`,
            visible,
            data: [ring],
            getPolygon: (d) => d,
            stroked: true,
            filled: false,
            getLineColor: [255, 0, 255],
            getLineWidth: 1,
            lineWidthUnits: 'pixels',
            lineWidthMinPixels: 1,
          }),
        )
      }

      if (debug.showTileIndex) {
        layers.push(
          new TextLayer<TileLabel>({
            id: `${id}-labels`,
            visible,
            data: buildTileLabels(extent, z),
            getPosition: (d) => d.position,
            getText: (d) => d.text,
            getColor: [255, 255, 255],
            getSize: 12,
            sizeUnits: 'pixels',
            getTextAnchor: 'middle',
            getAlignmentBaseline: 'center',
          }),
        )
      }
    }

    return layers
  }
}
