import { useWatcher } from 'alova/client'
import { defineStore } from 'pinia'
import Api from '@/api'
import type { ItemSearchVo } from '@/api/services/main/globals'

/** 筛选器和点位详情共享当前地区的物品目录。 */
export const useAreaItemsStore = defineStore('area-items', () => {
  const areaIdList = shallowRef<number[]>([])
  const { data: list, loading } = useWatcher(
    () =>
      Api.main.item.listItemIdByType({
        cacheFor: {
          mode: 'restore',
          expire: 60 * 60 * 1000,
        },
        data: {
          typeIdList: [],
          areaIdList: areaIdList.value,
          size: 300,
          sort: ['sortIndex-'],
        },
        transform: (data) => data.data?.record ?? [],
      }),
    [areaIdList],
    {
      initialData: [],
      abortLast: true,
      immediate: false,
      middleware: ({ method }, next) => {
        if ((method.data as ItemSearchVo)?.areaIdList?.length) next()
      },
    },
  )
  const byId = computed(() => new Map(list.value.map((item) => [item.id, item])))
  return { areaIdList, list, loading, byId }
})
