<script setup lang="ts">
import { onClickOutside } from '@vueuse/core'
import { ListboxFilter, ListboxRoot } from 'reka-ui'
import { useI18n } from 'vue-i18n'
import type { ItemVo } from '@/api/services/main/globals'
import { RegularChromeClose, RegularSearch } from '@/ui/g-icons'
import ItemSelectItemList from './item-select-item-list.vue'

const props = defineProps<{
  itemList: ItemVo[]
  selectedIds: number[]
  loading: boolean
  hasArea: boolean
}>()
const emit = defineEmits<{ toggle: [itemId: number] }>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()
const resultsId = useId()
const listbox = useTemplateRef('listbox')
const panel = useTemplateRef('panel')
const input = useTemplateRef('input')
const searchText = ref('')
const composing = ref(false)
const keyword = computed(() => searchText.value.trim().toLowerCase())
const appliedKeyword = ref('')
const pending = computed(() => composing.value || keyword.value !== appliedKeyword.value)
const results = computed(() => {
  const query = appliedKeyword.value
  return query
    ? props.itemList.filter((item) => item.name?.toLowerCase().includes(query))
    : props.itemList
})

// 输入框即时回显，选词结束后再筛选。清空或切区时取消尚未执行的搜索。
watch([keyword, composing], ([value, isComposing], _, onCleanup) => {
  if (isComposing || value === appliedKeyword.value) return
  if (!value) {
    appliedKeyword.value = ''
    return
  }
  const timer = setTimeout(() => {
    appliedKeyword.value = value
    // Reka 在输入时定位首项，防抖后需要让键盘焦点跟随新结果。
    if (open.value && results.value.length) listbox.value?.highlightFirstItem()
  }, 200)
  onCleanup(() => clearTimeout(timer))
})

function clearSearch() {
  searchText.value = ''
  input.value?.focus()
}

function closeSearch(event: KeyboardEvent) {
  if (!open.value || event.isComposing || event.defaultPrevented || event.repeat) return
  event.preventDefault()
  input.value?.focus({ preventScroll: true })
  open.value = false
}

function onFocusOut(event: FocusEvent) {
  if (event.relatedTarget instanceof Node && !panel.value?.contains(event.relatedTarget)) {
    open.value = false
  }
}

onClickOutside(panel, () => {
  open.value = false
})
</script>

<template>
  <ListboxRoot ref="listbox" :model-value="selectedIds" multiple as-child>
    <div
      ref="panel"
      class="item-search"
      :class="{ 'is-open': open }"
      @keydown.esc="closeSearch"
      @focusout="onFocusOut"
    >
      <div class="menu-search">
        <label class="search-field">
          <RegularSearch class="size-4 shrink-0" aria-hidden="true" />
          <ListboxFilter v-model="searchText" as-child>
            <input
              ref="input"
              type="text"
              inputmode="search"
              autocomplete="off"
              spellcheck="false"
              :placeholder="t('sider.filter.search')"
              :aria-label="t('sider.filter.search')"
              :aria-controls="open ? resultsId : undefined"
              @focus="open = true"
              @click="open = true"
              @input="open = true"
              @compositionstart="composing = true"
              @compositionend="composing = false"
            />
          </ListboxFilter>
        </label>
        <button
          v-if="searchText"
          type="button"
          :aria-label="t('sider.filter.clearSearch')"
          @click="clearSearch"
        >
          <RegularChromeClose class="size-4" aria-hidden="true" />
        </button>
      </div>

      <div v-if="open" class="search-results" :aria-busy="pending" @mousedown.left.prevent>
        <ItemSelectItemList
          :id="resultsId"
          :inert="pending"
          :item-list="results"
          :selected-ids="selectedIds"
          :loading="loading"
          :has-area="hasArea"
          @toggle="!pending && emit('toggle', $event)"
        />
      </div>
    </div>
  </ListboxRoot>
</template>

<style scoped>
.item-search {
  grid-area: 1 / 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  gap: var(--item-gap);
}
.item-search.is-open {
  grid-row-end: 3;
}
.item-search .menu-search {
  gap: 0;
}
.search-field {
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0;
  height: 100%;
  gap: 10px;
  cursor: text;
}
button {
  display: grid;
  place-items: center;
  min-width: 44px;
  height: 44px;
  border-radius: 10px;
  color: var(--menu-muted);
  cursor: pointer;
}
button:focus-visible {
  outline: 2px solid var(--menu-accent);
  outline-offset: -2px;
}
@media (hover: hover) {
  button:hover {
    color: var(--menu-accent);
    background: var(--menu-tint);
  }
}
.search-results {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--menu-line);
  border-radius: 14px;
  background: var(--menu-surface);
  box-shadow: 0 3px 10px #11244214;
  scrollbar-color: var(--menu-line) transparent;
}
.search-results :deep([data-highlighted] .item-select-item) {
  box-shadow: inset 3px 0 var(--menu-accent);
}
.search-results :deep([data-highlighted] .item-select-item:not(.is-selected)) {
  background: color-mix(in oklab, var(--menu-tint) 60%, transparent);
}
@container map-filter (height < 18rem) {
  .item-search .menu-search {
    margin-inline-start: 40%;
    padding-inline-start: 8px;
  }
  .search-field {
    gap: 5px;
  }
}
</style>
