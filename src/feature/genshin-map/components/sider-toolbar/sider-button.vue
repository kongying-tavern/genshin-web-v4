<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{
  icon: Component
  label: string
}>()
</script>

<template>
  <button type="button" class="sider-button">
    <component :is="icon" class="sider-button-icon" aria-hidden="true" />
    <span>{{ label }}</span>
  </button>
</template>

<style scoped>
.sider-button {
  --icon-fill-progress: 0%;
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  inline-size: 52px;
  block-size: 52px;
  padding: 0;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: inherit;
  font-size: 12px;
  line-height: 1.2;
  cursor: pointer;
}

.sider-button-icon {
  inline-size: 20px;
  block-size: 20px;
}

.sider-button:not(:disabled):hover {
  background: var(--color-brand-1);
}

.sider-button[aria-expanded='true'] {
  --icon-fill-progress: 100%;
  background: var(--color-brand-2);
}

.sider-button:focus-visible {
  outline: 2px solid var(--color-brand-6);
  outline-offset: -2px;
}

.sider-button:disabled {
  opacity: 0.45;
  cursor: default;
}
</style>
