<script setup lang="ts">
import { GCheckbox, GInput, GRadioGroup, GSelect, GSwitch, GTextarea } from '@/ui/commons'

definePage({
  meta: {
    title: '通用组件',
  },
})

function createPreview(scheme: 'light' | 'dark', title: string) {
  return {
    scheme,
    title,
    name: '',
    element: undefined as string | undefined,
    notes: '',
    code: 'A-7',
  }
}

const previews = reactive([createPreview('light', '亮色'), createPreview('dark', '暗色')])
const markerCode = /^\d+$/
const elements = [
  { value: 'anemo', label: '风元素' },
  { value: 'geo', label: '岩元素' },
  { value: 'electro', label: '雷元素' },
  { value: 'dendro', label: '草元素' },
  { value: 'hydro', label: '水元素' },
  { value: 'pyro', label: '火元素' },
  { value: 'cryo', label: '冰元素', disabled: true },
]
const scopes = [
  { value: 'all', label: '全部点位' },
  { value: 'area', label: '当前区域' },
  { value: 'custom', label: '自定义', disabled: true },
]
</script>

<template>
  <div
    class="page-commons h-full overflow-y-auto bg-[--gl-0] px-4 py-6 font-sans text-[--gl-9] sm:px-6 lg:px-8"
  >
    <div class="mx-auto grid max-w-5xl gap-5">
      <h1 class="text-2xl font-semibold tracking-tight sm:text-3xl">通用组件</h1>

      <div class="grid items-start gap-5 lg:grid-cols-2">
        <section
          v-for="preview in previews"
          :id="`commons-${preview.scheme}`"
          :key="preview.scheme"
          :aria-labelledby="`commons-${preview.scheme}-title`"
          class="commons-preview min-w-0 rounded-xl border border-solid border-[--gl-2] bg-[light-dark(#fff,var(--gl-0))] text-[--gl-9]"
          :class="preview.scheme === 'light' ? '[color-scheme:light]' : '[color-scheme:dark]'"
        >
          <header class="border-b border-solid border-[--gl-2] px-4 py-3 sm:px-5">
            <h2 :id="`commons-${preview.scheme}-title`" class="text-base font-semibold">
              {{ preview.title }}
            </h2>
          </header>

          <div class="grid gap-5 p-4 sm:p-5">
            <div class="grid gap-3">
              <h3 class="text-sm font-semibold text-[--gl-7]">输入与选择</h3>
              <div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3">
                <div class="grid min-w-0 gap-1.5">
                  <label :for="`${preview.scheme}-marker-name`" class="text-sm">标记名称</label>
                  <GInput
                    :id="`${preview.scheme}-marker-name`"
                    v-model="preview.name"
                    placeholder="例如：风神瞳"
                  />
                </div>
                <div class="grid min-w-0 gap-1.5">
                  <label :for="`${preview.scheme}-element`" class="text-sm">元素类型</label>
                  <GSelect
                    :id="`${preview.scheme}-element`"
                    v-model="preview.element"
                    :options="elements"
                    :portal-to="`#commons-${preview.scheme}`"
                    placeholder="请选择元素"
                  />
                </div>
              </div>

              <div class="grid gap-1.5">
                <label :for="`${preview.scheme}-notes`" class="text-sm">备注</label>
                <GTextarea
                  :id="`${preview.scheme}-notes`"
                  v-model="preview.notes"
                  rows="2"
                  placeholder="记录点位附近的参照物"
                />
              </div>

              <div
                class="grid items-start grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3"
              >
                <div class="grid min-w-0 gap-1.5">
                  <label :for="`${preview.scheme}-marker-code`" class="text-sm">标记编号</label>
                  <GInput
                    :id="`${preview.scheme}-marker-code`"
                    v-model="preview.code"
                    inputmode="numeric"
                    :aria-invalid="!markerCode.test(preview.code)"
                    :aria-describedby="`${preview.scheme}-marker-code-hint`"
                  />
                  <p :id="`${preview.scheme}-marker-code-hint`" class="text-xs text-[--gl-6]">
                    请输入数字编号
                  </p>
                </div>
                <div class="grid min-w-0 gap-1.5">
                  <label :for="`${preview.scheme}-source`" class="text-sm">数据来源（只读）</label>
                  <GInput :id="`${preview.scheme}-source`" model-value="社区投稿" readonly />
                </div>
              </div>
            </div>

            <div class="grid gap-3 border-t border-solid border-[--gl-2] pt-4">
              <div>
                <h3
                  :id="`${preview.scheme}-scope-label`"
                  class="text-sm font-semibold text-[--gl-7]"
                >
                  显示范围
                </h3>
                <GRadioGroup
                  :aria-labelledby="`${preview.scheme}-scope-label`"
                  :options="scopes"
                  default-value="all"
                />
              </div>

              <div
                class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-x-3 gap-y-2"
              >
                <div class="grid justify-items-start">
                  <h3 class="text-sm font-semibold text-[--gl-7]">复选框</h3>
                  <GCheckbox :default-value="true">仅看未完成</GCheckbox>
                  <GCheckbox default-value="indeterminate">部分选中</GCheckbox>
                  <GCheckbox disabled>包含隐藏点位</GCheckbox>
                </div>
                <div class="grid content-start justify-items-start">
                  <h3 class="text-sm font-semibold text-[--gl-7]">开关</h3>
                  <GSwitch :default-value="true">显示标记</GSwitch>
                  <GSwitch>显示点位名称</GSwitch>
                  <GSwitch disabled>跟随定位</GSwitch>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
