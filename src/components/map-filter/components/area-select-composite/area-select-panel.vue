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
import { useI18n } from 'vue-i18n'
import type { AreaVo } from '@/api/services/main/globals'
import { RegularWorld, RegularLocation } from '@/ui/g-icons'
import AreaSelectItem from './area-select-item.vue'
import { useAreaIcon } from './use-area-icon'

const props = defineProps<AreaSelectPanelProps>()

const emits = defineEmits<{
  selectChild: [area: AreaVo]
  cancel: []
}>()

const { t } = useI18n()
const getAreaIcon = useAreaIcon()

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
</script>

<template>
  <div
    :inert="!open"
    ref="panel"
    role="group"
    :aria-label="t('sider.filter.area.select')"
    tabindex="-1"
    class="area-panel absolute inset-0 z-20 flex flex-col overflow-hidden rounded-xl border border-[--menu-line] bg-[--menu-surface] outline-none"
  >
    <div class="flex min-h-0 flex-1">
      <!-- 左侧：父级地区列表 -->
      <div class="w-[43%] min-w-0 flex flex-col border-r border-[--menu-line]">
        <div class="shrink-0 px-3 py-2 text-xs font-semibold text-[--menu-muted]">
          {{ t('sider.filter.area.title') }}
        </div>
        <div v-if="loading" class="min-h-0 overflow-hidden">
          <div v-for="i in 6" :key="i" class="h-12 flex items-center gap-2 px-3">
            <div class="size-6 shrink-0 rounded bg-[--gl-2] animate-pulse" />
            <div class="h-4 flex-1 rounded bg-[--gl-2] animate-pulse" />
          </div>
        </div>
        <ListboxRoot v-else :model-value="pendingParentId" class="min-h-0 flex-1 overflow-hidden">
          <ListboxContent
            :aria-label="t('sider.filter.area.title')"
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
                    :icon-url="getAreaIcon(option)"
                    :selected="option.id === pendingParentId"
                  >
                    <template #fallbackIcon>
                      <RegularWorld class="size-5" />
                    </template>
                  </AreaSelectItem>
                </ListboxItem>
              </template>
            </ListboxVirtualizer>
          </ListboxContent>
        </ListboxRoot>
      </div>

      <!-- 右侧：子级地区列表 -->
      <div class="subareas flex-1 min-w-0 flex flex-col bg-[--menu-paper]">
        <div class="shrink-0 px-3 py-2 text-xs font-semibold text-[--menu-muted]">
          {{ t('sider.filter.area.subarea') }}
        </div>
        <div v-if="loading" class="min-h-0 overflow-hidden">
          <div v-for="i in 6" :key="i" class="h-12 flex items-center gap-2 px-3">
            <div class="size-6 shrink-0 rounded bg-[--gl-2] animate-pulse" />
            <div class="h-4 flex-1 rounded bg-[--gl-2] animate-pulse" />
          </div>
        </div>
        <ListboxRoot
          v-else
          :key="pendingParentId"
          :model-value="selectedChildId"
          class="min-h-0 flex-1 overflow-hidden"
        >
          <ListboxContent
            :aria-label="t('sider.filter.area.subarea')"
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
                    :icon-url="getAreaIcon(option)"
                    :selected="option.id === selectedChildId"
                  >
                    <template #fallbackIcon>
                      <RegularLocation class="size-5" />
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
    <div class="flex shrink-0 items-center justify-end border-t border-[--menu-line] px-1 py-0.5">
      <button
        type="button"
        class="min-h-11 cursor-pointer rounded-lg px-5 text-sm font-semibold text-[--menu-accent] hover:bg-[--menu-tint] active:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[--color-brand-5]"
        @click="emits('cancel')"
      >
        {{ t('sider.filter.area.cancel') }}
      </button>
    </div>
  </div>
</template>
<style scoped>
.area-panel[inert] {
  opacity: 0;
  visibility: hidden;
  transform: translateX(18px);
  pointer-events: none;
}
@media (prefers-reduced-motion: no-preference) {
  .subareas :deep([role='listbox']) {
    animation: subareas-in 220ms var(--menu-ease);
  }
  @keyframes subareas-in {
    from {
      opacity: 0.4;
      transform: translateX(6px);
    }
  }
  .area-panel {
    transition:
      transform 300ms var(--menu-ease),
      opacity 150ms var(--menu-ease);
  }
  .area-panel[inert] {
    transition:
      transform 180ms var(--menu-ease),
      opacity 135ms var(--menu-ease),
      visibility 0s 180ms;
  }
}
</style>
