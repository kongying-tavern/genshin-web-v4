import { useRequest } from 'alova/client'
import { defineStore } from 'pinia'
import Api from '@/api'
import type { MarkerThin } from '@/feature/genshin-map/types'
import { useAsyncStore } from '@/stores/async'
// oxlint-disable-next-line import/default
import markerStateWorkerUrl from '@/stores/marker/decode.worker?worker&url'
import { invokeWorker } from '@/utils/worker'

export type { MarkerThin } from '@/feature/genshin-map/types'

export interface MarkerDetail {
  content: string
  picture: string
  videoPath: string
  refreshTime: number
  items: { itemId: number; iconId: number; count: number }[]
}

export const useMarkerStore = defineStore('marker', () => {
  const asyncStore = useAsyncStore()

  const {
    data,
    loading,
    downloading,
    abort: abortRequest,
    onSuccess: onRequestSuccess,
    onError: onRequestError,
  } = useRequest(Api.main.marker_doc.listMarkersByBinary(), {
    initialData: {
      markers: [],
      users: {},
    },
  })

  // 将请求过程接入 useAsyncStore：loading 触发时创建任务，downloading 汇报进度，
  // onSuccess / onError 完成或失败任务，用户在 Popover 中取消时中断请求。
  let requestTaskId: string | null = null

  const clearRequestTask = () => {
    requestTaskId = null
  }

  watch(
    loading,
    (value) => {
      if (!value) return
      if (requestTaskId) return
      const controller = new AbortController()
      controller.signal.addEventListener(
        'abort',
        () => {
          abortRequest()
        },
        { once: true },
      )
      requestTaskId = asyncStore.create({
        title: '加载点位数据',
        cancellable: true,
        controller,
      })
    },
    { immediate: true },
  )

  watch(downloading, (progress) => {
    if (!requestTaskId) return
    const { loaded, total } = progress
    if (total > 0) {
      asyncStore.update(requestTaskId, {
        progress: loaded / total,
        message: `${loaded} / ${total} bytes`,
      })
    }
  })

  onRequestSuccess(() => {
    if (!requestTaskId) return
    asyncStore.finish(requestTaskId)
    clearRequestTask()
  })

  onRequestError((event) => {
    if (!requestTaskId) return
    asyncStore.fail(requestTaskId, event.error)
    clearRequestTask()
  })

  const indexList = shallowRef<MarkerThin[]>([])

  /** 反查索引：itemId -> 包含该物品的 marker id 集合，供 filter 高效查询 */
  const itemMarkerIndex = computed(() => {
    const index = new Map<number, Set<string>>()
    for (const marker of indexList.value) {
      if (!marker.itemIds) continue
      for (const itemId of marker.itemIds) {
        let set = index.get(itemId)
        if (!set) {
          set = new Set()
          index.set(itemId, set)
        }
        set.add(marker.id)
      }
    }
    return index
  })

  let worker: Worker | undefined
  let currentController: AbortController | null = null
  onScopeDispose(() => {
    currentController?.abort()
    worker?.terminate()
    worker = undefined
  })

  /** 只允许读取当前已发布索引对应的详情。 */
  async function getDetail(id: string): Promise<MarkerDetail | null> {
    const list = indexList.value
    if (!worker || currentController || !list.length) return null
    const detail = await invokeWorker<string, MarkerDetail | null>(worker, id, { timeout: 5_000 })
    return list === indexList.value && !currentController ? detail : null
  }

  watch(
    () => data.value,
    async (value) => {
      currentController?.abort()

      const markerData = toRaw(value)
      if (!markerData || !(markerData instanceof ArrayBuffer)) {
        indexList.value = []
        return
      }

      const controller = new AbortController()
      currentController = controller

      try {
        const decoder = (worker ??= new Worker(markerStateWorkerUrl, {
          type: 'module',
          name: 'marker-data-decoder',
        }))
        const res = await asyncStore.run(
          async ({ progress, signal }) =>
            invokeWorker<ArrayBuffer, MarkerThin[]>(decoder, markerData, {
              timeout: 30_000,
              transfer: [markerData],
              signal,
              onProgress: (value, message) => progress(value, message),
            }),
          {
            title: '解码点位数据',
            controller,
          },
        )
        if (currentController === controller) {
          indexList.value = controller.signal.aborted ? [] : res
        }
      } catch {
        if (currentController === controller) indexList.value = []
      } finally {
        if (currentController === controller) currentController = null
      }
    },
    { immediate: true },
  )

  return {
    indexList: indexList as Readonly<ShallowRef<MarkerThin[]>>,
    itemMarkerIndex,
    getDetail,
  }
})
