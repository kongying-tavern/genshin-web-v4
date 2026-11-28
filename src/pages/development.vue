<script setup lang="ts">
import { router } from '@/router'

const components = computed(() => {
  return router
    .getRoutes()
    .filter((route) => route.path.startsWith('/development/') && route.meta.title)
    .map((route) => ({
      path: route.path,
      label: route.meta.title,
    }))
})
</script>

<template>
  <div class="page-development w-full h-full flex flex-col sm:flex-row">
    <!-- 左侧边栏 -->
    <aside
      class="shrink-0 border-b border-solid border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900 sm:w-50 sm:overflow-y-auto sm:border-b-0 sm:border-r"
    >
      <h2
        class="p-4 text-sm font-bold text-gray-500 uppercase tracking-wider dark:text-gray-400 max-sm:sr-only"
      >
        组件列表
      </h2>
      <nav class="flex gap-1 overflow-x-auto sm:flex-col">
        <RouterLink
          v-for="comp in components"
          :key="comp.path"
          :to="comp.path"
          class="shrink-0 whitespace-nowrap px-3 py-2 text-sm text-gray-700 hover:bg-gray-200 dark:text-gray-300 dark:hover:bg-gray-800 sm:whitespace-normal"
          active-class="!bg-blue-100 !text-blue-700 dark:!bg-blue-900 dark:!text-blue-300"
        >
          {{ comp.label }}
        </RouterLink>
      </nav>
    </aside>

    <!-- 右侧内容区 -->
    <main class="min-h-0 min-w-0 flex-1 overflow-hidden">
      <RouterView />
    </main>
  </div>
</template>
