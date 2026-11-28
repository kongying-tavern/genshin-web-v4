<script setup lang="ts" generic="T extends string | number">
import {
  SelectContent,
  SelectIcon,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectPortal,
  SelectRoot,
  SelectTrigger,
  SelectValue,
  SelectViewport,
  type SelectPortalProps,
} from 'reka-ui'
import { RegularChevronRight } from '@/ui/g-icons'
import './field-states.css'

defineOptions({ inheritAttrs: false })

defineProps<{
  options: readonly { value: T; label: string; disabled?: boolean }[]
  placeholder?: string
  defaultValue?: T
  disabled?: boolean
  name?: string
  required?: boolean
  autocomplete?: string
  portalTo?: SelectPortalProps['to']
}>()

const model = defineModel<T>()
</script>

<template>
  <SelectRoot
    v-model="model"
    :default-value="defaultValue"
    :disabled="disabled"
    :name="name"
    :required="required"
    :autocomplete="autocomplete"
  >
    <SelectTrigger
      v-bind="$attrs"
      class="g-select__trigger"
      :class="[
        'flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-solid px-3',
        'border-[--g-field-border] bg-[--g-field-bg] text-start text-sm text-[--g-field-text] [font-family:inherit]',
        'outline-2 outline-solid outline-offset-2 outline-[--g-field-outline] [cursor:var(--g-field-cursor)]',
        'transition-colors duration-150 motion-reduce:transition-none',
      ]"
    >
      <SelectValue :placeholder="placeholder" class="g-select__value min-w-0 truncate" />
      <SelectIcon as-child>
        <RegularChevronRight
          aria-hidden="true"
          class="g-select__icon size-4 shrink-0 rotate-[var(--g-select-chevron-rotation)] transition-[rotate] duration-150 motion-reduce:transition-none"
        />
      </SelectIcon>
    </SelectTrigger>

    <SelectPortal :to="portalTo">
      <SelectContent
        position="popper"
        :side-offset="6"
        :collision-padding="8"
        class="g-select__content"
        :class="[
          'z-50 flex flex-col overflow-hidden rounded-lg border border-solid font-sans shadow-lg',
          'w-[--reka-select-trigger-width] max-w-[--reka-select-content-available-width]',
          'max-h-[min(16rem,var(--reka-select-content-available-height))]',
          'border-[--g-select-menu-border] bg-[--g-select-menu-bg]',
        ]"
      >
        <SelectViewport class="g-select__viewport p-1">
          <SelectItem
            v-for="option in options"
            :key="option.value"
            :value="option.value"
            :disabled="option.disabled"
            class="g-select__option"
            :class="[
              'flex min-h-9 select-none items-center gap-2 rounded-md px-2 text-sm outline-none',
              'bg-[--g-select-option-bg] text-[--g-select-option-text] [cursor:var(--g-select-option-cursor)]',
            ]"
          >
            <SelectItemText class="min-w-0 flex-1 truncate">{{ option.label }}</SelectItemText>
            <SelectItemIndicator aria-hidden="true" class="grid size-4 shrink-0 place-items-center">
              <span
                class="block h-2.5 w-1.5 -translate-y-px rotate-45 border-b-2 border-r-2 border-solid border-current"
              />
            </SelectItemIndicator>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>

<style scoped>
.g-select__trigger {
  --g-select-chevron-rotation: 90deg;
}

.g-select__trigger[data-state='open'] {
  --g-select-chevron-rotation: 270deg;
}

/* Popper 渲染的面板节点没有当前组件的 scope ID。 */
:global(.g-select__content) {
  --g-select-menu-bg: light-dark(#fff, var(--gl-0));
  --g-select-menu-border: var(--gl-3);
}

.g-select__option {
  --g-select-option-bg: transparent;
  --g-select-option-highlight: var(--gl-1);
  --g-select-option-text: var(--gl-9);
  --g-select-option-cursor: pointer;
}

.g-select__option[data-state='checked'] {
  --g-select-option-bg: var(--color-brand-0);
  --g-select-option-highlight: var(--color-brand-2);
  --g-select-option-text: var(--color-brand-8);
}

.g-select__option[data-highlighted] {
  --g-select-option-bg: var(--g-select-option-highlight);
}

.g-select__option[data-disabled] {
  --g-select-option-bg: transparent;
  --g-select-option-text: var(--gl-6);
  --g-select-option-cursor: not-allowed;
}
</style>
