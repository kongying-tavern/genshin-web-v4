<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { ItemVo } from '@/api/services/main/globals'
import { RegularBulletedList } from '@/ui/g-icons'
import IconSelectItem from './item-selec-item.vue'

const { t } = useI18n()

defineProps<{
  itemTypeList: ItemVo[]
  selectedTypeIndex: number | undefined
  loading?: boolean
  getTypeSelectedCount: (typeId: number | undefined) => number
}>()

const emit = defineEmits<{
  select: [typeId: number]
}>()
</script>

<template>
  <div class="categories" role="group" :aria-label="t('sider.filter.categories')">
    <button type="button" :aria-pressed="selectedTypeIndex === -2" @click="emit('select', -2)">
      <IconSelectItem :item="{ name: t('sider.filter.all') }" :selected="selectedTypeIndex === -2">
        <template #icon>
          <RegularBulletedList class="size-5 shrink-0 p-0.5" aria-hidden="true" />
        </template>
      </IconSelectItem>
    </button>
    <template v-if="loading">
      <div v-for="i in 5" :key="i" class="h-11 flex items-center gap-2 px-3">
        <div class="size-6 rounded-full animate-pulse bg-[--gl-2]" />
        <div class="h-4 flex-1 rounded animate-pulse bg-[--gl-2]" />
      </div>
    </template>
    <template v-else>
      <button
        v-for="itemType in itemTypeList"
        :key="itemType.id"
        type="button"
        :aria-pressed="selectedTypeIndex === itemType.id"
        @click="emit('select', itemType.id!)"
      >
        <IconSelectItem :item="itemType" :selected="selectedTypeIndex === itemType.id">
          <template v-if="getTypeSelectedCount(itemType.id)" #suffix>
            <span class="category-count">{{ getTypeSelectedCount(itemType.id) }}</span>
          </template>
        </IconSelectItem>
      </button>
    </template>
  </div>
</template>
<style scoped>
.categories {
  flex: 0 0 39%;
  min-width: 0;
  overflow: hidden auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  background: color-mix(in oklab, var(--menu-paper) 70%, var(--menu-line));
  border-right: 1px solid var(--menu-line);
}
.categories button {
  display: block;
  width: 100%;
  text-align: start;
}
.categories button:focus-visible {
  outline: 2px solid var(--menu-accent);
  outline-offset: -2px;
  border-radius: 10px;
}
.category-count {
  flex: none;
  margin-inline-start: auto;
  min-width: 16px;
  padding-inline: 3px;
  text-align: center;
  background: var(--menu-accent);
  color: var(--menu-surface);
  font-size: 11px;
  line-height: 16px;
  border-radius: 7px;
}
</style>
