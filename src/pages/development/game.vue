<script setup lang="ts">
import { GameButton } from '@/ui/game'

definePage({
  meta: {
    title: '游戏组件',
  },
})

const lastAction = ref('')
</script>

<template>
  <div class="h-full overflow-y-auto bg-[--gl-0] px-4 py-6 text-[--gl-9] sm:px-6 lg:px-8">
    <div class="mx-auto grid max-w-5xl gap-5">
      <h1 class="text-2xl font-semibold tracking-tight sm:text-3xl">游戏组件</h1>
      <section
        aria-labelledby="mail-button-title"
        class="overflow-hidden rounded-xl border border-solid border-[--gl-2]"
      >
        <header class="grid gap-1 px-4 py-3 sm:px-5">
          <h2 id="mail-button-title" class="text-base font-semibold">邮箱按钮</h2>
          <p class="text-sm text-[--gl-7]">长按可查看按下效果，按住拖出后松开可取消点击。</p>
        </header>
        <div
          class="mail-preview flex flex-wrap items-center gap-x-[2.0625rem] gap-y-5 px-4 py-8 sm:px-8"
        >
          <GameButton @click="lastAction = '全部领取'">
            <template #icon>
              <svg viewBox="0 0 26 26" fill="currentColor" aria-hidden="true">
                <path d="M8 0h10v6.5h5.5L13 18 2.5 6.5H8zM2.5 16.5H8l5 5 5-5h5.5L13 27z" />
              </svg>
            </template>
            全部领取
          </GameButton>
          <GameButton @click="lastAction = '删除已读'">
            <template #icon>
              <svg
                viewBox="0 0 26 26"
                fill="currentColor"
                class="text-[#fa5c5b]"
                aria-hidden="true"
              >
                <path d="M9.5 1h7l1 1.5h4a1.5 1.5 0 0 1 1.5 1.5v2H3V4a1.5 1.5 0 0 1 1.5-1.5h4z" />
                <path
                  fill-rule="evenodd"
                  d="M4.5 8h17v15a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zm3 2.5v11h1.8v-11zm4.6 0v11h1.8v-11zm4.6 0v11h1.8v-11z"
                />
              </svg>
            </template>
            删除已读
          </GameButton>
        </div>
        <div class="grid justify-items-start gap-3 px-4 py-4 sm:px-5">
          <h3 class="text-sm font-semibold">小号无图标</h3>
          <GameButton class="[--game-button-font-size:1.125rem]" @click="lastAction = '确认'">
            确认
          </GameButton>
        </div>
        <p
          role="status"
          class="border-t border-solid border-[--gl-2] px-4 py-3 text-sm text-[--gl-7] sm:px-5"
        >
          最近点击：{{ lastAction || '尚未点击' }}
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.mail-preview {
  background: linear-gradient(115deg, #696670, #776e73);
}
</style>
