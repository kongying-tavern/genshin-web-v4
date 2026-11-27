<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { AsyncTasksPopover } from '@/components/async-tasks-popover'
import { useAppearance } from '@/feature/sider-menus/item-setting/use-appearance'
import { useSettingStore } from '@/stores/setting'

const settings = useSettingStore()
const { locale } = useI18n({ useScope: 'global' })
watch(
  () => settings.locale,
  (value) => {
    locale.value = value
    document.documentElement.lang = value
  },
  { immediate: true },
)
useAppearance()
</script>

<template>
  <RouterView />
  <AsyncTasksPopover />
</template>
