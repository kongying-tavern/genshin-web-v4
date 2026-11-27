import type { AppConfig, ConfigTileset } from '@/api/services/config/schema'
import type { ResolvedTileset } from '@/feature/genshin-map/types'

const AREA_ID = /^[AC]:[A-Z]+/

/** 地区可以通过多层模板继承底图，配置项的声明顺序不影响结果。 */
function resolveTileNode(tree: Record<string, ConfigTileset>, id: string) {
  let result: ConfigTileset = {}
  const seen = new Set<string>()
  let key: string | undefined = id
  while (key && Object.hasOwn(tree, key) && !seen.has(key)) {
    seen.add(key)
    const node: ConfigTileset = tree[key]
    const settings =
      result.settings && node.settings
        ? { ...node.settings, ...result.settings }
        : (result.settings ?? node.settings)
    result = { ...node, ...result, settings }
    key = node.extend
  }
  return result
}

export function parseTilesConfigs(
  { tiles = {}, webMap }: AppConfig,
  { includeDefinitions = false } = {},
): ResolvedTileset[] {
  const blocked = new Set(webMap?.blockArea)
  const sources: ResolvedTileset[] = []
  for (const [id, definition] of Object.entries(tiles)) {
    if (blocked.has(id)) continue
    const isArea = AREA_ID.test(id)
    if (!isArea && !(includeDefinitions && definition.code)) continue
    const node = resolveTileNode(tiles, id)
    // 系统目录中的底图定义可以自行声明整张图的边界，区域也可以补充自己的范围。
    if (!isArea && !node.size) continue
    sources.push({
      id,
      pathId: node.code ?? '',
      extension: node.extension ?? 'png',
      center: node.center ?? [0, 0],
      size: node.size ?? [1024, 1024],
      tilesOffset: node.tilesOffset ?? [0, 0],
      settings: node.settings,
    })
  }
  return sources
}
