<script setup lang="ts">
import { ListboxContent, ListboxItem, ListboxRoot, ListboxVirtualizer } from 'reka-ui'
import { useI18n } from 'vue-i18n'
import type { ItemVo } from '@/api/services/main/globals'
import IconSelectItem from './item-selec-item.vue'

const { t } = useI18n()

defineProps<{
  selectedOnly: boolean
  itemList: ItemVo[]
  selectedIds: number[]
  loading?: boolean
  hasArea: boolean
}>()

const emit = defineEmits<{
  toggle: [itemId: number]
}>()
</script>

<template>
  <ListboxRoot :model-value="selectedIds" multiple class="min-w-0 flex-1 overflow-hidden">
    <ListboxContent
      :aria-label="t('sider.filter.items')"
      class="h-full overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-width:thin]"
    >
      <template v-if="loading">
        <div v-for="i in 8" :key="i" class="h-[46px] flex items-center gap-2 px-3">
          <div class="size-6 rounded-full animate-pulse bg-[--gl-2]" />
          <div class="h-4 flex-1 rounded animate-pulse bg-[--gl-2]" />
        </div>
      </template>
      <template v-else-if="!hasArea">
        <div
          class="h-full flex items-center justify-center text-sm px-2 text-center text-[--menu-muted]"
        >
          {{ t('sider.filter.area.select') }}
        </div>
      </template>
      <template v-else-if="itemList.length === 0">
        <div
          class="h-full flex items-center justify-center text-sm px-2 text-center text-[--menu-muted]"
        >
          {{ t(selectedOnly && !selectedIds.length ? 'sider.filter.none' : 'sider.filter.empty') }}
        </div>
      </template>
      <ListboxVirtualizer
        v-else
        :options="itemList"
        :estimate-size="46"
        :text-content="(item: ItemVo) => item.name ?? ''"
      >
        <template #default="{ option }">
          <ListboxItem
            :value="option.id!"
            class="w-full rounded-lg focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[--color-brand-5]"
            @select.prevent="() => emit('toggle', option.id!)"
          >
            <IconSelectItem :item="option" :selected="selectedIds.includes(option.id!)" />
          </ListboxItem>
        </template>
      </ListboxVirtualizer>
    </ListboxContent>
  </ListboxRoot>
</template>
<style scoped>
@media (prefers-reduced-motion: no-preference) {
  [role='listbox'] {
    animation: items-in 230ms var(--menu-ease);
  }
  @keyframes items-in {
    from {
      opacity: 0.4;
      transform: translateX(6px);
    }
  }
}
</style>
