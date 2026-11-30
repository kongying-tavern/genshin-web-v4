<script setup lang="ts">
import { CheckboxIndicator, CheckboxRoot } from 'reka-ui'
import './choice-states.css'

type CheckedState = boolean | 'indeterminate'

const props = defineProps<{
  defaultValue?: CheckedState
  disabled?: boolean
  name?: string
  required?: boolean
  value?: string
}>()

const model = defineModel<CheckedState | undefined>({ default: undefined })
</script>

<template>
  <CheckboxRoot
    v-model="model"
    v-bind="props"
    v-slot="{ state }"
    class="g-checkbox"
    :class="[
      'inline-flex min-h-9 items-center gap-2 border-0 bg-transparent p-0 text-start text-sm [font-family:inherit]',
      'text-[--g-choice-label] [outline:none] [cursor:var(--g-choice-cursor)]',
    ]"
  >
    <span
      aria-hidden="true"
      class="g-checkbox__box"
      :class="[
        'grid size-5 shrink-0 place-items-center rounded-md border border-solid',
        'border-[--g-choice-border] bg-[--g-choice-bg] text-[--g-choice-ink]',
        'outline-2 outline-solid outline-offset-2 outline-[--g-choice-outline]',
        'transition-colors duration-150 motion-reduce:transition-none',
      ]"
    >
      <CheckboxIndicator class="grid place-items-center">
        <span v-if="state === 'indeterminate'" class="block h-0.5 w-2.5 rounded-full bg-current" />
        <span
          v-else
          class="block h-2.5 w-1.5 -translate-y-px rotate-45 border-b-2 border-r-2 border-solid border-current"
        />
      </CheckboxIndicator>
    </span>
    <slot />
  </CheckboxRoot>
</template>
