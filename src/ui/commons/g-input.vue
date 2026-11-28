<script setup lang="ts" generic="T extends string | number = string">
import { Primitive } from 'reka-ui'
import './field-states.css'

const model = defineModel<T>()
</script>

<template>
  <Primitive
    as-child
    class="g-input"
    :class="[
      'block h-10 w-full min-w-0 appearance-none rounded-lg border border-solid px-3',
      'border-[--g-field-border] bg-[--g-field-bg] text-sm text-[--g-field-text] [font-family:inherit]',
      'placeholder:text-[--g-field-placeholder] placeholder:opacity-100 [cursor:var(--g-field-cursor)]',
      'outline-2 outline-solid outline-offset-2 outline-[--g-field-outline]',
      'transition-colors duration-150 motion-reduce:transition-none',
    ]"
  >
    <input v-model="model" />
  </Primitive>
</template>
