import { queryCache } from 'alova'
import { ref, shallowRef } from 'vue'
import type { ZodType } from 'zod'
import { alovaInstance } from './alovaInstance'
import { getAppConfig, getSystemTiles } from './apiDefinitions'
import { appConfigSchema, systemTilesSchema } from './schema'

interface ConfigSnapshot<T> {
  data: T
  hash?: string
}

function createConfigResource<T>(
  path: string,
  schema: ZodType<T>,
  readLegacy: () => Promise<T | undefined>,
  needsUpgrade?: (cached: T, next: T) => boolean,
) {
  const method = alovaInstance.Get<ConfigSnapshot<T>>(path, {
    meta: { responseSchema: schema, withContentHash: true },
    headers: { 'Accept': 'application/json', 'Content-Type': null },
    cacheFor: { mode: 'restore', expire: Infinity },
    cache: 'no-cache',
  })
  // Alova 默认的键不含 baseURL。用独立的键区分快照格式和配置服务。
  method.key = `config-snapshot:v1:${method.baseURL}${path}`
  const snapshot = shallowRef<ConfigSnapshot<T>>()
  const loading = ref(true)
  const error = shallowRef<Error>()
  let pending: Promise<void> | undefined

  async function refresh() {
    error.value = undefined
    if (!snapshot.value) {
      loading.value = true
      const cached = await queryCache(method).catch(() => undefined)
      if (cached) {
        snapshot.value = cached
        loading.value = false
      }
    }

    try {
      // 继续使用最近一次成功的配置，同时让浏览器向配置服务重新验证内容。
      const next = await method.send(true)
      if (
        !next.hash ||
        next.hash !== snapshot.value?.hash ||
        needsUpgrade?.(snapshot.value.data, next.data)
      ) {
        snapshot.value = next
      }
    } catch (cause) {
      if (!snapshot.value) {
        // 旧版只保存校验过的字段，升级后离线仍可使用，但无法还原原文件的哈希。
        const data = await readLegacy().catch(() => undefined)
        if (data) snapshot.value = { data }
        else error.value = cause instanceof Error ? cause : new Error(String(cause))
      }
    } finally {
      loading.value = false
    }
  }

  function reload() {
    return (pending ??= refresh().finally(() => {
      pending = undefined
    }))
  }

  return () => {
    void reload()
    return { snapshot, loading, error, reload }
  }
}

export const useWebappConfig = createConfigResource('/webapp.json', appConfigSchema, () =>
  queryCache(getAppConfig()),
)

export const useSystemTilesConfig = createConfigResource(
  '/system.json',
  systemTilesSchema,
  () => queryCache(getSystemTiles()),
  // 旧版快照只保留 tiles，即使服务端原文的哈希没变也要补齐刷新规则。
  (cached, next) => !cached.editor && !!next.editor,
)
