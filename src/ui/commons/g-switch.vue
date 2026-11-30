<script setup lang="ts">
import { SwitchRoot, SwitchThumb } from 'reka-ui'
import './choice-states.css'

const props = defineProps<{
  defaultValue?: boolean
  disabled?: boolean
  name?: string
  required?: boolean
  value?: string
}>()

const model = defineModel<boolean | undefined>({ default: undefined })
</script>

<template>
  <SwitchRoot
    v-model="model"
    v-bind="props"
    class="g-switch"
    :class="[
      'inline-flex min-h-9 items-center gap-2 border-0 bg-transparent p-0 text-start text-sm [font-family:inherit]',
      'text-[--g-choice-label] [outline:none] [cursor:var(--g-choice-cursor)]',
    ]"
  >
    <span
      aria-hidden="true"
      class="g-switch__track"
      :class="[
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-solid',
        'border-[--g-choice-border] bg-[--g-choice-bg]',
        'outline-2 outline-solid outline-offset-2 outline-[--g-choice-outline]',
        'transition-colors duration-150 motion-reduce:transition-none',
      ]"
    >
      <SwitchThumb
        class="g-switch__thumb"
        :class="[
          'absolute size-4 rounded-full bg-[--g-choice-ink] [inset-inline-start:var(--g-switch-thumb-inset)]',
          'transition-[inset-inline-start,background-color] duration-150 motion-reduce:transition-none',
        ]"
      />
    </span>
    <slot />
  </SwitchRoot>
</template>

<style scoped>
.g-switch {
  --g-switch-thumb-inset: 0.1875rem;
}

.g-switch[data-state='checked'] {
  --g-switch-thumb-inset: 1.4375rem;
}
</style>
