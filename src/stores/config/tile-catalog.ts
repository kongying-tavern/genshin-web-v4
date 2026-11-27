import { computed, ref, shallowRef, watch } from 'vue'
import { useSystemTilesConfig } from '@/api/services/config/snapshot'
import { db } from '@/database'
import { getScopeTileLevels, groupTileScopes } from '@/feature/genshin-map/core/tile-grid'
import type { TileResourceScope } from '@/feature/genshin-map/core/tile-grid'
import { useConfigStore } from './index'
import { parseTilesConfigs } from './merge'

// 修改网格算法或持久化结构时更新版本。只保留最近使用的一版目录。
const CATALOG_KEY = 'tile-catalog:v1'

interface CachedCatalog {
  webappHash: string
  systemHash: string
  scopes: Map<string, TileResourceScope>
}

export function useTileCatalog() {
  const app = useConfigStore()
  const system = useSystemTilesConfig()
  const scopes = shallowRef(new Map<string, TileResourceScope>())
  const preparing = ref(false)
  let cached: CachedCatalog | undefined
  const restored = db.kv
    .get(CATALOG_KEY)
    .then((entry) => {
      cached = entry?.value as CachedCatalog | undefined
    })
    .catch(() => undefined)

  watch(
    [() => app.config, () => app.webappHash, system.snapshot],
    async ([config, webappHash, directory], _, onCleanup) => {
      if (!directory) return
      let obsolete = false
      onCleanup(() => {
        obsolete = true
      })
      preparing.value = true
      await restored
      if (obsolete) return
      const systemHash = directory.hash
      if (
        webappHash &&
        systemHash &&
        cached?.webappHash === webappHash &&
        cached.systemHash === systemHash &&
        cached.scopes instanceof Map
      ) {
        scopes.value = cached.scopes
      } else {
        const tilesets = parseTilesConfigs(
          { tiles: directory.data.tiles, webMap: config.webMap },
          { includeDefinitions: true },
        )
        const catalog = new Map<string, TileResourceScope>()
        for (const [code, scope] of groupTileScopes(tilesets)) {
          catalog.set(code, { code, levels: getScopeTileLevels(scope) })
        }
        scopes.value = catalog
        if (webappHash && systemHash) {
          cached = { webappHash, systemHash, scopes: catalog }
          // 仅持久化配置决定的范围和数量。本地缓存文件与缺失记录在扫描时重新核对。
          void db.kv
            .put({ key: CATALOG_KEY, namespace: 'tile-catalog', value: cached })
            .catch(() => {})
        }
      }
      preparing.value = false
    },
    { immediate: true },
  )

  return {
    scopes,
    loading: computed(() => system.loading.value || preparing.value),
    error: system.error,
    reload: system.reload,
  }
}
