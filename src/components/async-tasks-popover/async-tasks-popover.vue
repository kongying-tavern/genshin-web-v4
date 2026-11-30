<script setup lang="ts">
import { useEventListener, useMediaQuery } from '@vueuse/core'
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent } from 'reka-ui'
import { useRoute } from 'vue-router'
import { useAsyncStore } from '@/stores'
import AsyncTaskItem from './async-task-item.vue'

const asyncStore = useAsyncStore()
const route = useRoute()
const narrow = useMediaQuery('(width < 52rem)')
const narrowMap = computed(() => route.name === '/map/' && narrow.value)
const open = ref(false)
const titleId = useId()

const viewport = window.visualViewport
const viewportTop = ref(viewport?.offsetTop ?? 0)
useEventListener(viewport, ['resize', 'scroll'], () => {
  viewportTop.value = viewport?.offsetTop ?? 0
})
</script>

<template>
  <PopoverRoot v-if="asyncStore.hasVisibleTasks" v-model:open="open">
    <PopoverTrigger
      :class="[
        'async-tasks-trigger',
        { 'narrow-map-trigger': narrowMap },
        'fixed z-50',
        'flex items-center gap-2 pl-3 pr-3.5 min-h-[44px] rounded-full',
        'bg-[--gl-1] border border-[--gl-3]',
        'shadow-lg text-[--gl-7]',
        'hover:bg-[--gl-2] active:bg-[--gl-3]',
        'transition-colors select-none cursor-pointer',
      ]"
      :style="narrowMap ? { '--async-viewport-top': `${viewportTop}px` } : undefined"
      :aria-label="
        asyncStore.hasRunning ? `当前有 ${asyncStore.runningCount} 个任务正在进行` : undefined
      "
    >
      <!-- 旋转指示器 / 完成状态 -->
      <div class="relative size-5 grid place-content-center">
        <template v-if="asyncStore.hasRunning">
          <div
            class="size-4 rounded-full border-2 border-[--gl-3] border-t-[--color-brand-6] animate-spin"
          />
        </template>
        <template v-else>
          <svg viewBox="0 0 16 16" class="size-4 text-[--color-brand-6]">
            <path
              d="M3.5 8.5L6.5 11.5L12.5 5.5"
              stroke="currentColor"
              stroke-width="1.75"
              stroke-linecap="round"
              stroke-linejoin="round"
              fill="none"
            />
          </svg>
        </template>

        <!-- 失败徽标 -->
        <span
          v-if="asyncStore.hasError"
          class="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-red-500 ring-1 ring-[--gl-1]"
        />
      </div>

      <div class="text-xs tabular-nums leading-none">
        <template v-if="asyncStore.hasRunning"> {{ asyncStore.runningCount }} 项进行中 </template>
        <template v-else> 任务列表 </template>
      </div>
    </PopoverTrigger>

    <PopoverPortal>
      <PopoverContent
        as-child
        :side-offset="8"
        :collision-padding="16"
        :side="narrowMap ? 'bottom' : 'top'"
        :side-flip="!narrowMap"
        align="end"
      >
        <div
          :aria-labelledby="titleId"
          :class="[
            'async-tasks-content',
            { 'narrow-map-content': narrowMap },
            'overflow-hidden',
            'rounded-xl border border-[--gl-3]/50',
            'bg-[--gl-0] shadow-xl',
            'flex flex-col',
            'z-50',
          ]"
        >
          <div
            class="shrink-0 flex items-center px-3 h-9 border-b border-[--gl-3]/50 text-sm text-[--gl-7]"
          >
            <h2 :id="titleId" class="flex-1">异步任务</h2>
            <button
              v-if="asyncStore.list.some((t) => t.status !== 'running' && t.status !== 'pending')"
              class="px-2 h-6 text-xs rounded text-[--gl-6] hover:bg-[--gl-2] transition-colors"
              @click="asyncStore.clearFinished"
            >
              清除已完成
            </button>
          </div>

          <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <AsyncTaskItem v-for="task in asyncStore.list" :key="task.id" :task="task" />
          </div>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.async-tasks-trigger {
  right: max(16px, env(safe-area-inset-right));
  bottom: max(16px, env(safe-area-inset-bottom));
}

.narrow-map-trigger {
  top: calc(var(--async-viewport-top, 0px) + env(safe-area-inset-top) + 12px);
  bottom: auto;
}

.async-tasks-content {
  width: min(
    20rem,
    calc(100dvw - max(16px, env(safe-area-inset-left)) - max(16px, env(safe-area-inset-right))),
    var(--reka-popover-content-available-width, 100dvw)
  );
  max-height: min(60dvh, var(--reka-popover-content-available-height, 60dvh));
}

.narrow-map-content {
  /* 碰撞内边距已留出 16px，补足底栏占用的其余空间。 */
  max-height: clamp(
    0px,
    calc(var(--reka-popover-content-available-height, 60dvh) - 60px - env(safe-area-inset-bottom)),
    60dvh
  );
}
</style>
