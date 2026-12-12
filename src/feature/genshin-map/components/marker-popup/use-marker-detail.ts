import { defineStore } from 'pinia'
import { useI18n } from 'vue-i18n'
import { useSystemTilesConfig } from '@/api/services/config/snapshot'
import { useMarkerStore, type MarkerDetail, type MarkerThin } from '@/stores/marker'

// 仅在第一次遇到特殊刷新规则时加载系统配置，与瓦片目录共享快照。
const useRefreshRules = defineStore('marker-refresh-rules', () => {
  const { snapshot } = useSystemTilesConfig()
  const rules = computed(() => snapshot.value?.data.editor?.refreshTimeSpecial)
  return { rules }
})

function mediaUrl(raw?: string) {
  const value = raw?.trim()
  if (!value) return
  try {
    const url = new URL(value, value.startsWith('/') ? location.origin : undefined)
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href
  } catch {
    // 不可解析的地址不作为图片或链接展示。
  }
}

export function useMarkerDetail(marker: Readonly<Ref<MarkerThin>>) {
  const { t, locale } = useI18n()
  const store = useMarkerStore()
  const detail = shallowRef<MarkerDetail | null>()
  const retry = ref(0)

  watch(
    [marker, retry],
    async ([current], _, onCleanup) => {
      let stale = false
      onCleanup(() => {
        stale = true
      })
      detail.value = undefined
      const result = await store.getDetail(current.id).catch(() => null)
      if (!stale) detail.value = result
    },
    { immediate: true },
  )

  const refresh = computed(() => {
    const ms = detail.value?.refreshTime
    if (ms === undefined) return ''
    if (ms === 0) return t('marker.noRefresh')
    if (ms < 0) {
      const label = useRefreshRules().rules?.find((rule) => rule.value === ms)?.label
      return label || t('marker.specialRefresh')
    }
    const [unit, divisor] =
      ms % 3600000 === 0
        ? ['hour', 3600000]
        : ms % 60000 === 0
          ? ['minute', 60000]
          : ['second', 1000]
    const interval = new Intl.NumberFormat(locale.value, {
      style: 'unit',
      unit,
      unitDisplay: 'long',
    }).format(ms / divisor)
    return t('marker.refreshInterval', { interval })
  })

  return {
    detail,
    refresh,
    picture: computed(() => mediaUrl(detail.value?.picture)),
    video: computed(() => mediaUrl(detail.value?.videoPath)),
    reload: () => {
      retry.value++
    },
  }
}
