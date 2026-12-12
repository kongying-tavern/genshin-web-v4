<script setup lang="ts">
import { useRequest, useWatcher } from 'alova/client'
import { useI18n } from 'vue-i18n'
import Api from '@/api'
import type { ItemSearchVo, ItemVo } from '@/api/services/main/globals'
import { RegularSearch, RegularChromeClose } from '@/ui/g-icons'
import ItemSelectItemList from './item-select-item-list.vue'
import ItemSelectTypeList from './item-select-type-list.vue'

const props = defineProps<{
  areaIdList?: number[]
}>()

const { t } = useI18n()
const search = useTemplateRef('search')
const selectedTypeIndex = ref<number>(-2)
const selectedItemIds = defineModel<number[]>('selectedItemIds', {
  required: false,
  default: () => [],
})
const searchText = ref('')

// 地区变化时重置已选物品
watch(
  () => props.areaIdList,
  () => {
    selectedItemIds.value = []
    searchText.value = ''
    selectedTypeIndex.value = -2
  },
)

const { data: rawItemTypeList, loading: typeLoading } = useRequest(
  Api.main.item_type.listItemType({
    cacheFor: {
      mode: 'restore',
      expire: 60 * 60 * 1000,
    },
    transform: (data) => data.data ?? [],
  }),
  {
    initialData: [],
  },
)

const itemTypeList = computed(() => {
  const list = rawItemTypeList.value
    .filter(({ isFinal }) => isFinal)
    .toSorted((a, b) => (b.sortIndex ?? 0) - (a.sortIndex ?? 0))
  return list
})

// 切换地区后加载该地区的全部物品
const { data: rawItemList, loading: itemLoading } = useWatcher(
  () => {
    return Api.main.item.listItemIdByType({
      cacheFor: {
        mode: 'restore',
        expire: 60 * 60 * 1000,
      },
      data: {
        typeIdList: [],
        areaIdList: props.areaIdList ?? [],
        size: 300,
        sort: ['sortIndex-'],
      },
      transform: (data) => data.data?.record ?? [],
    })
  },
  [() => props.areaIdList],
  {
    initialData: [],
    abortLast: true,
    immediate: !!props.areaIdList?.length,
    middleware: ({ method }, next) => {
      if (!(method.data as ItemSearchVo)?.areaIdList?.length) {
        return
      }
      next()
    },
  },
)

// 切换左侧类型时前端筛选物品
const itemList = computed(() => {
  const typeId = selectedTypeIndex.value
  const allItems = rawItemList.value
  const query = searchText.value.trim().toLowerCase()

  let filtered: ItemVo[]

  // -1: 已选物品
  if (typeId === -1) {
    const selectedSet = new Set(selectedItemIds.value)
    const result: ItemVo[] = []
    for (let i = 0; i < allItems.length; i++) {
      const item = allItems[i]
      if (item.id !== undefined && selectedSet.has(item.id)) {
        result.push(item)
      }
    }
    filtered = result
  }
  // -2: 全部分类
  else if (typeId === -2) {
    filtered = allItems
  }
  // 按类型筛选
  else {
    const result: ItemVo[] = []
    for (let i = 0; i < allItems.length; i++) {
      const item = allItems[i]
      const typeIds = item.typeIdList
      if (typeIds) {
        for (let j = 0; j < typeIds.length; j++) {
          if (typeIds[j] === typeId) {
            result.push(item)
            break
          }
        }
      }
    }
    filtered = result
  }

  // 按名称关键词筛选
  if (query) {
    return filtered.filter((item) => item.name?.toLowerCase().includes(query))
  }

  return filtered
})

// 切换物品选中状态
function toggleItemSelect(itemId: number | undefined) {
  if (itemId === undefined) return
  const idx = selectedItemIds.value.indexOf(itemId)
  if (idx === -1) {
    selectedItemIds.value = [...selectedItemIds.value, itemId]
  } else {
    selectedItemIds.value = selectedItemIds.value.filter((id) => id !== itemId)
  }
}

// 计算每个类型下已选物品的数量
const typeSelectedCountMap = computed(() => {
  const map = new Map<number, number>()
  const selectedSet = new Set(selectedItemIds.value)

  for (const item of rawItemList.value) {
    if (item.id !== undefined && selectedSet.has(item.id) && item.typeIdList) {
      for (const typeId of item.typeIdList) {
        map.set(typeId, (map.get(typeId) || 0) + 1)
      }
    }
  }

  return map
})

// 获取类型已选数量
function getTypeSelectedCount(typeId: number | undefined) {
  if (typeId === undefined) return 0
  return typeSelectedCountMap.value.get(typeId) || 0
}

function clearSearch() {
  searchText.value = ''
  search.value?.focus()
}
</script>

<template>
  <div class="item-select">
    <div class="menu-search">
      <RegularSearch class="size-4 shrink-0" aria-hidden="true" />
      <input
        ref="search"
        v-model="searchText"
        type="text"
        inputmode="search"
        autocomplete="off"
        :placeholder="t('sider.filter.search')"
        :aria-label="t('sider.filter.search')"
      />
      <button
        v-if="searchText"
        type="button"
        class="clear-search"
        :aria-label="t('sider.filter.clearSearch')"
        @click="clearSearch"
      >
        <RegularChromeClose class="size-4" aria-hidden="true" />
      </button>
    </div>

    <div class="item-browser">
      <ItemSelectTypeList
        :item-type-list="itemTypeList"
        :selected-type-index="selectedTypeIndex"
        :loading="typeLoading"
        :get-type-selected-count="getTypeSelectedCount"
        @select="(id: number) => (selectedTypeIndex = id)"
      />

      <ItemSelectItemList
        :key="selectedTypeIndex"
        :item-list="itemList"
        :selected-only="selectedTypeIndex === -1"
        :selected-ids="selectedItemIds"
        :loading="itemLoading"
        :has-area="!!areaIdList?.length"
        @toggle="toggleItemSelect"
      />
    </div>
    <footer class="selection">
      <button
        type="button"
        :aria-pressed="selectedTypeIndex === -1"
        @click="selectedTypeIndex = selectedTypeIndex === -1 ? -2 : -1"
      >
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="m2.5 6 2.2 2.3L9 4M12 6h9M2.5 16l2.2 2.3L9 14m3 2h9" />
        </svg>
        {{ t('sider.filter.selected') }}
        <span :key="selectedItemIds.length" class="selection-count" aria-live="polite">{{
          selectedItemIds.length
        }}</span>
      </button>
      <button type="button" :disabled="!selectedItemIds.length" @click="selectedItemIds = []">
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.9"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M3 5v6h6M3.5 10a8.5 8.5 0 1 1 1.9 8" />
        </svg>
        {{ t('sider.filter.clear') }}
      </button>
    </footer>
  </div>
</template>

<style scoped>
.item-select {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  gap: 9px;
}

.item-browser {
  display: flex;
  flex: 1;
  min-height: 0;
  border: 1px solid var(--menu-line);
  border-radius: 14px;
  overflow: hidden;
  background: var(--menu-surface);
  scrollbar-color: var(--menu-line) transparent;
}

.selection {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  margin-block: -3px -6px;
  color: var(--menu-muted);
}

.selection button,
.clear-search {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  gap: 7px;
  padding-inline: 8px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.selection button:first-child {
  color: var(--menu-ink);
}
.selection button[aria-pressed='true'] {
  background: var(--menu-tint);
  color: var(--menu-accent);
}
.selection button:disabled {
  opacity: 0.6;
  cursor: default;
}
.selection-count {
  min-width: 21px;
  padding-inline: 5px;
  border-radius: 8px;
  line-height: 21px;
  background: var(--menu-accent);
  color: var(--menu-surface);
  font-variant-numeric: tabular-nums;
}
button:focus-visible {
  outline: 2px solid var(--menu-accent);
  outline-offset: -2px;
}
@media (hover: hover) {
  button:enabled:hover {
    color: var(--menu-accent);
    background: var(--menu-tint);
  }
}
@media (prefers-reduced-motion: no-preference) {
  .selection-count {
    animation: count-in 310ms var(--menu-spring);
  }
  @keyframes count-in {
    from {
      transform: scale(0.65);
    }
  }
  button {
    transition:
      background 160ms var(--menu-ease),
      color 160ms var(--menu-ease),
      transform 220ms var(--menu-spring);
  }
  button:enabled:active {
    transform: scale(0.94);
  }
}

@container map-filter (height < 18rem) {
  .item-select {
    gap: 4px;
  }
  .menu-search {
    margin-inline-start: 40%;
    gap: 5px;
    padding-inline-start: 8px;
  }
}
</style>
