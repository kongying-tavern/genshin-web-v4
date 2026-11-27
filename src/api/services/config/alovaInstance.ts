import { createAlova } from 'alova'
import fetchAdapter from 'alova/fetch'
import VueHook from 'alova/vue'
import { createKvCache } from '../../utils/kv-cache'

export const alovaInstance = createAlova({
  baseURL: import.meta.env.VITE_SERVICE_CONFIG_URL,
  timeout: 15000,
  statesHook: VueHook,
  l2Cache: createKvCache('config-service'),
  cacheFor: {
    GET: {
      mode: 'restore',
      expire: 30 * 60 * 1000,
    },
  },
  requestAdapter: fetchAdapter(),
  responded: async (res, method) => {
    if (!res.ok) {
      throw new Error(res.statusText || `status ${res.status}`)
    }
    const contentType = res.headers.get('content-type')
    if (!method.meta?.withContentHash && !contentType?.startsWith('application/json')) {
      return res
    }

    const bytes = method.meta?.withContentHash ? await res.arrayBuffer() : undefined
    const json = bytes ? JSON.parse(new TextDecoder().decode(bytes)) : await res.json()
    const data = method.meta?.responseSchema ? method.meta.responseSchema.parse(json) : json
    if (!bytes) return data

    // 哈希覆盖配置文件原文，包括当前 schema 未使用的字段。
    const digest = await globalThis.crypto?.subtle?.digest('SHA-256', bytes)
    const hash =
      digest && Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
    return { data, hash }
  },
})
