<script setup lang="ts">
import { useAreaStore, useFilterStore } from '@/stores'
import AreaSelect from './components/area-select-composite/area-select.vue'
import FilterModeSelector from './components/filter-mode-selector.vue'
import ItemSelect from './components/item-select-composite/item-select.vue'

const areaStore = useAreaStore()
const filterStore = useFilterStore()

const selectedAreaCode = defineModel<string | undefined>('areaCode', {
  required: false,
  default: '',
})

const selectedParent = computed(() => areaStore.getParentArea(selectedAreaCode.value))
const selectedChild = computed(() => areaStore.getAreaByCode(selectedAreaCode.value))

const selectedAreaIdList = computed(() => (selectedChild.value ? [selectedChild.value.id!] : []))

const selectedFilterModeIndex = ref(0)
const isAreaExpanded = ref(false)

const selectedItemIds = ref<number[]>([])

watch(
  selectedItemIds,
  (ids) => {
    filterStore.applyFilter('basic', { itemIds: ids })
  },
  { immediate: true },
)
</script>

<template>
  <div class="map-filter relative flex min-h-0 min-w-0 flex-1 flex-col text-[--text-color]">
    <div class="filter-controls">
      <FilterModeSelector
        v-model:selected-index="selectedFilterModeIndex"
        :inert="isAreaExpanded"
      />
      <AreaSelect
        v-model="selectedAreaCode"
        v-model:expanded="isAreaExpanded"
        :area-source="areaStore.areaSource"
        :loading="areaStore.loading"
        :selected-parent="selectedParent"
        :selected-child="selectedChild"
        class="min-w-0"
      />
    </div>

    <!-- 物品选择器（含类型） -->
    <ItemSelect
      v-model:selected-item-ids="selectedItemIds"
      :area-id-list="selectedAreaIdList"
      :inert="isAreaExpanded"
    />
  </div>
</template>

<style lang="css" scoped>
.map-filter {
  --text-color: light-dark(oklch(0.38 0.02 269.72), oklch(0.92 0.02 83.06));
  container: map-filter / size;
}

.filter-controls {
  display: grid;
  gap: 0.25rem;
  flex: none;
  margin-block-end: 0.25rem;
}

@container map-filter (height < 12rem) {
  .filter-controls {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    align-items: center;
  }
}
</style>
