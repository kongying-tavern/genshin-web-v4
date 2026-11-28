<script setup lang="ts" generic="T extends string | number">
import {
  RadioGroupIndicator,
  RadioGroupItem,
  RadioGroupRoot,
  type RadioGroupRootProps,
} from 'reka-ui'
import './choice-states.css'

defineProps<{
  options: readonly { value: T; label: string; disabled?: boolean }[]
  defaultValue?: T
  disabled?: boolean
  name?: string
  required?: boolean
  orientation?: RadioGroupRootProps['orientation']
}>()

const model = defineModel<T>()
</script>

<template>
  <RadioGroupRoot
    :model-value="model"
    :default-value="defaultValue"
    :disabled="disabled"
    :name="name"
    :required="required"
    :orientation="orientation"
    class="g-radio-group flex flex-wrap gap-x-4 data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-start"
    @update:model-value="model = $event as T"
  >
    <RadioGroupItem
      v-for="option in options"
      :key="option.value"
      :value="option.value"
      :disabled="option.disabled"
      class="g-radio-group__item"
      :class="[
        'inline-flex min-h-9 items-center gap-2 border-0 bg-transparent p-0 text-start text-sm [font-family:inherit]',
        'text-[--g-choice-label] [outline:none] [cursor:var(--g-choice-cursor)]',
      ]"
    >
      <span
        aria-hidden="true"
        class="g-radio-group__circle"
        :class="[
          'grid size-5 shrink-0 place-items-center rounded-full border border-solid',
          'border-[--g-choice-border] bg-[--g-choice-bg]',
          'outline-2 outline-solid outline-offset-2 outline-[--g-choice-outline]',
          'transition-colors duration-150 motion-reduce:transition-none',
        ]"
      >
        <RadioGroupIndicator class="size-2 rounded-full bg-[--g-choice-ink]" />
      </span>
      {{ option.label }}
    </RadioGroupItem>
  </RadioGroupRoot>
</template>
