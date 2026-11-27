import { defineStore } from 'pinia'
import type { AppConfig } from '@/api/services/config/schema'
import { useWebappConfig } from '@/api/services/config/snapshot'
import type { ResolvedTileset } from '@/feature/genshin-map/types'
import { parseTilesConfigs } from './merge'

/**
 * 应用前置配置
 */
export const useConfigStore = defineStore('config', () => {
  const { snapshot, loading, error, reload: loadConfig } = useWebappConfig()
  const config = computed<AppConfig>(() => snapshot.value?.data ?? {})

  const tiles = computed(() => {
    try {
      return parseTilesConfigs(config.value).reduce(
        (map, item) => map.set(item.id, item),
        new Map<string, ResolvedTileset>(),
      )
    } catch (error) {
      console.error(error)
      return new Map<string, ResolvedTileset>()
    }
  })

  return {
    config,
    webappHash: computed(() => snapshot.value?.hash),
    loading,
    error,
    tiles,
    loadConfig,
  }
})
