import { useRequest } from 'alova/client'
import { computed } from 'vue'
import Api from '@/api'
import { groupTileScopes } from '@/feature/genshin-map/core/tile-grid'
import { useConfigStore } from './index'
import { parseTilesConfigs } from './merge'

export function useTileCatalog() {
  const app = useConfigStore()
  const { data, loading, error, send } = useRequest(Api.config.getSystemTiles(), {
    initialData: { tiles: {} },
  })
  const scopes = computed(() =>
    groupTileScopes(
      parseTilesConfigs(
        { tiles: data.value.tiles, webMap: app.config.webMap },
        { includeDefinitions: true },
      ),
    ),
  )
  return { scopes, loading, error, reload: () => send() }
}
