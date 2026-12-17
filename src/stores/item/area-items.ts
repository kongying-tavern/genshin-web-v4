import { defineStore } from 'pinia'
import Api from '@/api'
import type { ItemVo } from '@/api/services/main/globals'

function requestPage(areaIdList: number[], current: number) {
  return Api.main.item.listItemIdByType({
    cacheFor: { mode: 'restore', expire: 60 * 60 * 1000 },
    data: { typeIdList: [], areaIdList, current, size: 300, sort: ['sortIndex-'] },
  })
}

/** 筛选器和点位详情共享当前地区的物品目录。 */
export const useAreaItemsStore = defineStore('area-items', () => {
  const areaIdList = shallowRef<number[]>([])
  const list = shallowRef<ItemVo[]>([])
  const loading = ref(false)

  watch(areaIdList, async (ids, _, onCleanup) => {
    list.value = []
    loading.value = !!ids.length
    if (!ids.length) return

    // 切区时取消正在读取的页，旧请求即使命中缓存也不能覆盖新地区。
    let request: ReturnType<typeof requestPage> | undefined
    let cancelled = false
    onCleanup(() => {
      cancelled = true
      request?.abort()
    })
    const items: ItemVo[] = []
    try {
      for (let current = 1; ; current++) {
        request = requestPage(ids, current)
        const { data } = await request.send()
        if (cancelled || !data?.record?.length) break
        items.push(...data.record)
        if (data.total === undefined || items.length >= data.total) break
      }
    } catch (error) {
      if (!cancelled) console.error('加载地区物品失败', error)
    } finally {
      request = undefined
      if (!cancelled) {
        list.value = items
        loading.value = false
      }
    }
  })
  const byId = computed(() => new Map(list.value.map((item) => [item.id, item])))
  return { areaIdList, list, loading, byId }
})
