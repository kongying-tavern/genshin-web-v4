<script setup lang="ts">
import { Primitive } from 'reka-ui'
import './field-states.css'

const model = defineModel<string>()
</script>

<template>
  <Primitive
    as-child
    class="g-textarea"
    :class="[
      'block w-full min-w-0 resize-y appearance-none rounded-lg border border-solid px-3 py-2',
      'border-[--g-field-border] bg-[--g-field-bg] text-sm text-[--g-field-text] [font-family:inherit]',
      'placeholder:text-[--g-field-placeholder] placeholder:opacity-100 [cursor:var(--g-field-cursor)]',
      'outline-2 outline-solid outline-offset-2 outline-[--g-field-outline]',
      'transition-colors duration-150 motion-reduce:transition-none',
    ]"
  >
    <textarea v-model="model" />
  </Primitive>
</template>
