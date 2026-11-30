<script lang="ts">
export interface AreaSelectPanelProps {
  areaSource: AreaVo[]
  loading?: boolean
  open?: boolean
  selectedParentId?: number
  selectedChildId?: number
}
</script>

<script setup lang="ts">
// 地区选择面板组件
import { ListboxRoot, ListboxContent, ListboxVirtualizer, ListboxItem } from 'reka-ui'
import type { AreaVo } from '@/api/services/main/globals'
import { useIconStore } from '@/stores'
import { RegularWorld, RegularLocation } from '@/ui/g-icons'
import AreaSelectItem from './area-select-item.vue'

const props = defineProps<AreaSelectPanelProps>()

const emits = defineEmits<{
  selectChild: [area: AreaVo]
  cancel: []
}>()

const iconStore = useIconStore()

const pendingParentId = ref<number>()
const panel = useTemplateRef('panel')

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    pendingParentId.value = props.selectedParentId
    await nextTick()
    if (props.open) panel.value?.focus({ preventScroll: true })
  },
)

const parentAreaList = computed(() => {
  return props.areaSource.filter(({ parentId: pid }) => {
    return pid === undefined || pid < 0
  })
})

const childAreaList = computed(() => {
  const pid = pendingParentId.value
  if (pid === undefined) {
    return []
  }
  return props.areaSource.filter(({ isFinal, parentId }) => {
    return isFinal && parentId === pid
  })
})

const handleSelectParent = (area: AreaVo) => {
  pendingParentId.value = area.id
}

const getIconUrl = (iconId?: number) => {
  if (!iconId) return undefined
  return iconStore.idMap.get(iconId)?.url
}
</script>

<template>
  <div
    v-show="open"
    ref="panel"
    role="group"
    aria-label="选择地区"
    tabindex="-1"
    class="absolute inset-0 z-20 flex flex-col overflow-hidden rounded-xl border border-[--gl-3]/50 bg-[--gl-0]"
  >
    <div class="flex min-h-0 flex-1">
      <!-- 左侧：父级地区列表 -->
      <div class="flex-1 min-w-0 flex flex-col border-r border-[--gl-3]/50">
        <div class="shrink-0 px-3 py-1 text-xs font-medium">地区</div>
        <div v-if="loading" class="min-h-0 overflow-hidden">
          <div v-for="i in 6" :key="i" class="h-12 flex items-center gap-2 px-3">
            <div class="size-6 shrink-0 rounded bg-[--gl-2] animate-pulse" />
            <div class="h-4 flex-1 rounded bg-[--gl-2] animate-pulse" />
          </div>
        </div>
        <ListboxRoot v-else :model-value="pendingParentId" class="min-h-0 flex-1 overflow-hidden">
          <ListboxContent
            aria-label="地区"
            class="h-full overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-width:thin]"
          >
            <ListboxVirtualizer
              v-if="parentAreaList.length"
              :options="parentAreaList"
              :estimate-size="48"
              :text-content="(item) => item.name ?? ''"
            >
              <template #default="{ option }">
                <ListboxItem
                  :value="option.id!"
                  class="w-full focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[--color-brand-5]"
                  @select="() => handleSelectParent(option)"
                >
                  <AreaSelectItem
                    :area="option"
                    :icon-url="getIconUrl(option.iconId)"
                    :selected="option.id === pendingParentId"
                  >
                    <template #fallbackIcon>
                      <RegularWorld class="size-3.5" />
                    </template>
                  </AreaSelectItem>
                </ListboxItem>
              </template>
            </ListboxVirtualizer>
          </ListboxContent>
        </ListboxRoot>
      </div>

      <!-- 右侧：子级地区列表 -->
      <div class="flex-1 min-w-0 flex flex-col bg-[--gl-2]/20">
        <div class="shrink-0 px-3 py-1 text-xs font-medium">子地区</div>
        <div v-if="loading" class="min-h-0 overflow-hidden">
          <div v-for="i in 6" :key="i" class="h-12 flex items-center gap-2 px-3">
            <div class="size-6 shrink-0 rounded bg-[--gl-2] animate-pulse" />
            <div class="h-4 flex-1 rounded bg-[--gl-2] animate-pulse" />
          </div>
        </div>
        <ListboxRoot v-else :model-value="selectedChildId" class="min-h-0 flex-1 overflow-hidden">
          <ListboxContent
            aria-label="子地区"
            class="h-full overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-width:thin]"
          >
            <ListboxVirtualizer
              v-if="childAreaList.length"
              :options="childAreaList"
              :estimate-size="48"
              :text-content="(item) => item.name ?? ''"
            >
              <template #default="{ option }">
                <ListboxItem
                  :value="option.id!"
                  class="w-full focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[--color-brand-5]"
                  @select="emits('selectChild', option)"
                >
                  <AreaSelectItem
                    :area="option"
                    :icon-url="getIconUrl(option.iconId)"
                    :selected="option.id === selectedChildId"
                  >
                    <template #fallbackIcon>
                      <RegularLocation class="size-3.5" />
                    </template>
                  </AreaSelectItem>
                </ListboxItem>
              </template>
            </ListboxVirtualizer>
          </ListboxContent>
        </ListboxRoot>
      </div>
    </div>

    <!-- 底部操作栏 -->
    <div class="flex shrink-0 items-center justify-end border-t border-[--gl-2] px-3 py-0.5">
      <button
        type="button"
        class="min-h-11 rounded-md px-3 text-sm hover:bg-[--gl-1] active:bg-[--gl-2] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[--color-brand-5]"
        @click="emits('cancel')"
      >
        取消
      </button>
    </div>
  </div>
</template>
