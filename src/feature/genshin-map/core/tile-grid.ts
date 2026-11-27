import type { ResolvedTileset } from '../types'

export const TILE_MIN_ZOOM = -3
export const TILE_MAX_ZOOM = 0
export const TILE_PIXEL_SIZE = 256
export const TILE_ZOOM_MAPPING = 13

export type TileExtent = [minX: number, minY: number, maxX: number, maxY: number]

export interface TileLevel {
  z: number
  minX: number
  minY: number
  /** 右、下边界的瓦片索引（不包含） */
  endX: number
  endY: number
  total: number
}

export const getTileExtent = ({
  tilesOffset: [x, y],
  size: [width, height],
}: ResolvedTileset): TileExtent => [x, y, x + width, y + height]

export const getTileSpacing = (z: number) => TILE_PIXEL_SIZE / 2 ** z

/** Deck 正交视口从 floor(min) 开始，只访问严格小于 max 的索引。 */
export const getTileLevel = (extent: TileExtent, z: number): TileLevel => {
  const spacing = getTileSpacing(z)
  const minX = Math.floor(extent[0] / spacing)
  const minY = Math.floor(extent[1] / spacing)
  const endX = Math.ceil(extent[2] / spacing)
  const endY = Math.ceil(extent[3] / spacing)
  return { z, minX, minY, endX, endY, total: Math.max(0, endX - minX) * Math.max(0, endY - minY) }
}

export const getTileLevels = (tileset: ResolvedTileset) => {
  const extent = getTileExtent(tileset)
  return Array.from({ length: TILE_MAX_ZOOM - TILE_MIN_ZOOM + 1 }, (_, i) =>
    getTileLevel(extent, TILE_MIN_ZOOM + i),
  )
}

export function* iterateTileIndices({ z, minX, minY, endX, endY }: TileLevel) {
  for (let x = minX; x < endX; x++) {
    for (let y = minY; y < endY; y++) yield { x, y, z }
  }
}

export const getTileQuery = (
  { pathId, extension }: Pick<ResolvedTileset, 'pathId' | 'extension'>,
  { x, y, z }: { x: number; y: number; z: number },
) => ({ pathId, extension, x, y, z, zMapping: TILE_ZOOM_MAPPING })

export interface TileScope {
  code: string
  tilesets: ResolvedTileset[]
}

export const groupTileScopes = (tilesets: Iterable<ResolvedTileset>) => {
  const scopes = new Map<string, TileScope>()
  for (const tileset of tilesets) {
    const code = tileset.pathId
    if (!code.trim()) continue
    const scope = scopes.get(code)
    if (scope) scope.tilesets.push(tileset)
    else scopes.set(code, { code, tilesets: [tileset] })
  }
  return scopes
}

export interface ScopeTileLevel {
  z: number
  total: number
  /** 同一后缀下的矩形互不重叠，一个索引对应一个资源文件。 */
  ranges: Map<string, TileLevel[]>
}

export interface TileResourceScope {
  code: string
  levels: ScopeTileLevel[]
}

/** 按矩形的左右边界切片，然后在每个切片内合并覆盖的纵向区间。 */
function unionTileRanges(ranges: TileLevel[]): TileLevel[] {
  const nonempty = ranges.filter((range) => range.total > 0).sort((a, b) => a.minY - b.minY)
  const edges = [...new Set(nonempty.flatMap(({ minX, endX }) => [minX, endX]))].sort(
    (a, b) => a - b,
  )
  const union: TileLevel[] = []
  for (let i = 1; i < edges.length; i++) {
    const minX = edges[i - 1]
    const endX = edges[i]
    let merged: TileLevel | undefined
    for (const range of nonempty) {
      if (range.minX >= endX || range.endX <= minX) continue
      if (merged && range.minY <= merged.endY) {
        merged.endY = Math.max(merged.endY, range.endY)
      } else {
        merged = { z: range.z, minX, endX, minY: range.minY, endY: range.endY, total: 0 }
        union.push(merged)
      }
      merged.total = (endX - minX) * (merged.endY - merged.minY)
    }
  }
  return union
}

export const getScopeTileLevels = ({ tilesets }: TileScope): ScopeTileLevel[] => {
  const levels = Array.from({ length: TILE_MAX_ZOOM - TILE_MIN_ZOOM + 1 }, (_, i) => ({
    z: TILE_MIN_ZOOM + i,
    total: 0,
    ranges: new Map<string, TileLevel[]>(),
  }))
  for (const tileset of tilesets) {
    for (const range of getTileLevels(tileset)) {
      const level = levels[range.z - TILE_MIN_ZOOM]
      const ranges = level.ranges.get(tileset.extension)
      if (ranges) ranges.push(range)
      else level.ranges.set(tileset.extension, [range])
    }
  }
  for (const level of levels) {
    for (const [extension, ranges] of level.ranges) {
      const union = unionTileRanges(ranges)
      level.ranges.set(extension, union)
      for (const range of union) level.total += range.total
    }
  }
  return levels
}

export const isScopeTileFile = (level: ScopeTileLevel, filename: string) => {
  const match = /^(-?\d+)_(-?\d+)\.(.+)$/.exec(filename)
  if (!match) return false
  const x = Number(match[1])
  const y = Number(match[2])
  const extension = match[3]
  if (filename !== `${x}_${y}.${extension}`) return false
  return (
    level.ranges
      .get(extension)
      ?.some((range) => x >= range.minX && x < range.endX && y >= range.minY && y < range.endY) ??
    false
  )
}

export function* iterateScopeTileQueries(scope: Pick<TileScope, 'code'>, level: ScopeTileLevel) {
  for (const [extension, ranges] of level.ranges) {
    const source = { pathId: scope.code, extension }
    for (const range of ranges) {
      for (const index of iterateTileIndices(range)) yield getTileQuery(source, index)
    }
  }
}
