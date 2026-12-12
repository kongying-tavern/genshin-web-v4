<script setup lang="ts">
import { useAreaStore, useFilterStore } from '@/stores'
import AreaSelect from './components/area-select-composite/area-select.vue'
import '@/styles/map-menu.css'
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
  <div class="map-filter map-menu-theme relative flex min-h-0 min-w-0 flex-1 flex-col">
    <AreaSelect
      v-model="selectedAreaCode"
      v-model:expanded="isAreaExpanded"
      :area-source="areaStore.areaSource"
      :loading="areaStore.loading"
      :selected-parent="selectedParent"
      :selected-child="selectedChild"
    />
    <ItemSelect
      v-model:selected-item-ids="selectedItemIds"
      :area-id-list="selectedAreaIdList"
      :inert="isAreaExpanded"
    />
  </div>
</template>

<style scoped>
.map-filter {
  container: map-filter / size;
  min-block-size: 9rem;
  /* 限制地区面板滑动时的横向溢出，给按钮和搜索框的焦点轮廓留出空间。 */
  overflow-x: clip;
  overflow-clip-margin: 4px;
}
</style>
