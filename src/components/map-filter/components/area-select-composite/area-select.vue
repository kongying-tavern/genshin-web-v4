<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import type { AreaVo } from '@/api/services/main/globals'
import { useIcon } from '@/hooks/use-icon'
import { RegularLocation } from '@/ui/g-icons'
import AreaSelectPanel from './area-select-panel.vue'

const isExpanded = defineModel<boolean>('expanded', { default: false })
const selectedAreaCode = defineModel<string | undefined>('modelValue', {
  required: false,
  default: '',
})

const props = defineProps<{
  areaSource: AreaVo[]
  loading: boolean
  selectedParent?: AreaVo
  selectedChild?: AreaVo
}>()

const panelId = useId()
const areaSelect = useTemplateRef('areaSelect')
const trigger = useTemplateRef<HTMLButtonElement>('trigger')
const { url: childIconUrl } = useIcon(computed(() => props.selectedChild?.iconId))
const { url: parentIconUrl } = useIcon(computed(() => props.selectedParent?.iconId))

const collapse = async () => {
  isExpanded.value = false
  await nextTick()
  trigger.value?.focus({ preventScroll: true })
}

const toggle = () => {
  if (isExpanded.value) {
    void collapse()
  } else {
    isExpanded.value = true
  }
}

useEventListener(document, 'keydown', (event) => {
  if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || !isExpanded.value) {
    return
  }
  const button = trigger.value
  if (!button?.getClientRects().length || button.closest('[inert]')) return

  const scope = button.closest('[data-genshin-map]') ?? areaSelect.value
  const target = event.target
  if (target !== document.body && target !== document.documentElement) {
    if (!(target instanceof Node && scope?.contains(target))) return
  }

  event.preventDefault()
  if (!event.repeat) void collapse()
})

const handleSelectChild = (area: AreaVo) => {
  selectedAreaCode.value = area.code
  void collapse()
}
</script>

<template>
  <div ref="areaSelect" class="shrink-0 select-none text-[--gl-7]">
    <!-- 回显态 -->
    <button
      ref="trigger"
      type="button"
      class="flex min-h-11 w-full items-center gap-2 rounded-xl px-2 text-left hover:bg-[--gl-0] active:bg-[--gl-2] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[--color-brand-5]"
      :aria-expanded="isExpanded"
      :aria-controls="panelId"
      :tabindex="isExpanded ? -1 : undefined"
      @click="toggle"
    >
      <!-- 子地区图标 -->
      <span
        class="relative size-8 shrink-0 overflow-hidden rounded-lg bg-[--gl-1]"
        aria-hidden="true"
      >
        <span
          v-if="childIconUrl || parentIconUrl"
          class="absolute inset-0 bg-current"
          :style="{
            mask: `url(${childIconUrl ?? parentIconUrl})`,
            maskSize: 'contain',
          }"
        />
        <span v-else class="absolute inset-0 flex items-center justify-center">
          <RegularLocation class="size-5" />
        </span>
      </span>

      <!-- 文本信息 -->
      <span class="min-w-0 flex-1">
        <span class="block truncate text-sm font-semibold">
          <template v-if="selectedParent && selectedChild">
            <span>
              {{ selectedParent.name }}
            </span>
            <span class="mx-1 font-normal">|</span>
            <span>
              {{ selectedChild.name }}
            </span>
          </template>
          <template v-else>
            <span class="font-normal">选择地区</span>
          </template>
        </span>
        <span class="block truncate text-xs">
          {{ selectedChild?.code ?? '---' }}
        </span>
      </span>
    </button>

    <!-- 选择态 -->
    <AreaSelectPanel
      :id="panelId"
      :open="isExpanded"
      :area-source="props.areaSource"
      :loading="props.loading"
      :selected-parent-id="selectedParent?.id"
      :selected-child-id="selectedChild?.id"
      @cancel="collapse"
      @select-child="handleSelectChild"
    />
  </div>
</template>
