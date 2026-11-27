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
import type { ResolvedTileset, TileLoader } from '../../types'

/** 缩放偏移量 */
const ZOOM_MAPPING = 13
/** TileLayer 的最小/最大 tile z（与 createTileLayer 的 minZoom/maxZoom 对齐） */
const TILE_MIN_ZOOM = -3
const TILE_MAX_ZOOM = 0
/** TileLayer 的 tileSize（common space 单位） */
const TILE_PIXEL_SIZE = 256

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

interface TileExtent {
  xmin: number
  xmax: number
  ymin: number
  ymax: number
}

/** 计算 tile 图层边界 */
const getExtent = (data: ResolvedTileset): TileExtent => {
  const {
    size: { 0: w, 1: h },
    tilesOffset: { 0: ox, 1: oy },
  } = data
  return {
    xmin: ox,
    xmax: w + ox,
    ymin: oy,
    ymax: h + oy,
  }
}

/** 与 deck.gl TileLayer 一致的 effective z（clamp 到 min/maxZoom） */
const getEffectiveTileZoom = (viewportZoom: number): number => {
  let z = Math.ceil(viewportZoom)
  if (z < TILE_MIN_ZOOM) z = TILE_MIN_ZOOM
  if (z > TILE_MAX_ZOOM) z = TILE_MAX_ZOOM
  return z
}

/** tile 在 common space 的边长 = tileSize * 2^(-z) */
const getTileSpacing = (z: number): number => TILE_PIXEL_SIZE * Math.pow(2, -z)

interface GridLayoutLine {
  sourcePosition: [number, number]
  targetPosition: [number, number]
}

/** 生成布局网格线段（覆盖 extent，对齐 tile 边界） */
const buildGridLayout = (extent: TileExtent, z: number): GridLayoutLine[] => {
  const spacing = getTileSpacing(z)
  const minTx = Math.floor(extent.xmin / spacing)
  const maxTx = Math.ceil(extent.xmax / spacing)
  const minTy = Math.floor(extent.ymin / spacing)
  const maxTy = Math.ceil(extent.ymax / spacing)
  const xStart = minTx * spacing
  const xEnd = maxTx * spacing
  const yStart = minTy * spacing
  const yEnd = maxTy * spacing
  const lines: GridLayoutLine[] = []
  for (let tx = minTx; tx <= maxTx; tx++) {
    const x = tx * spacing
    lines.push({ sourcePosition: [x, yStart], targetPosition: [x, yEnd] })
  }
  for (let ty = minTy; ty <= maxTy; ty++) {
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
  const minTx = Math.floor(extent.xmin / spacing)
  const maxTx = Math.ceil(extent.xmax / spacing) - 1
  const minTy = Math.floor(extent.ymin / spacing)
  const maxTy = Math.ceil(extent.ymax / spacing) - 1
  const labels: TileLabel[] = []
  for (let tx = minTx; tx <= maxTx; tx++) {
    for (let ty = minTy; ty <= maxTy; ty++) {
      labels.push({
        position: [(tx + 0.5) * spacing, (ty + 0.5) * spacing],
        text: `${tx},${ty},${z}`,
      })
    }
  }
  return labels
}

const createTileLayer = (
  id: string,
  tileset: ResolvedTileset,
  visible: boolean,
  loadTile: TileLoader,
) => {
  const { xmax, xmin, ymax, ymin } = getExtent(tileset)

  const tileLayer = new TileLayer<TileData | null>({
    id: `${id}-${encodeURIComponent(tileset.pathId)}/${encodeURIComponent(tileset.extension)}`,
    data: null,
    visible,
    minZoom: TILE_MIN_ZOOM,
    maxZoom: TILE_MAX_ZOOM,
    tileSize: TILE_PIXEL_SIZE,
    extent: [xmin, ymin, xmax, ymax],
    refinementStrategy: 'best-available',
    TilesetClass: GenshinTileset,
    maxCacheByteSize: 512 * 2 ** 20,
    maxRequests: 64,
    getTileData: async ({ index, signal }) => {
      signal?.throwIfAborted()
      try {
        const bmp = await loadTile(
          {
            pathId: tileset.pathId,
            x: index.x,
            y: index.y,
            z: index.z,
            zMapping: ZOOM_MAPPING,
            extension: tileset.extension,
          },
          signal,
        )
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
    const extent = getExtent(data)
    const layers: Layer[] =
      !debug || debug.showTile ? [createTileLayer(id, data, visible, loadTile)] : []

    if (debug) {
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
        const ring: [number, number][] = [
          [extent.xmin, extent.ymin],
          [extent.xmax, extent.ymin],
          [extent.xmax, extent.ymax],
          [extent.xmin, extent.ymax],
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
