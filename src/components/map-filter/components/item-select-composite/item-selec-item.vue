<script setup lang="ts">
import type { ItemVo } from '@/api/services/main/globals'
import IconRenderer from '@/components/icon-renderer/icon-renderer.vue'

defineProps<{ item: ItemVo; selected?: boolean }>()
</script>

<template>
  <div class="item-select-item" :class="{ 'is-selected': selected }">
    <slot name="icon">
      <IconRenderer class="item-icon" :icon-id="item.iconId" aria-hidden="true">
        <template #empty><span class="placeholder" /></template>
        <template #error><span class="placeholder" /></template>
      </IconRenderer>
    </slot>
    <span class="truncate" :title="item.name">{{ item.name }}</span>
    <slot name="suffix" />
    <svg class="tick" width="17" height="17" viewBox="0 0 18 18" aria-hidden="true">
      <path
        d="m4.8 9 2.8 2.8 5.6-5.7"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  </div>
</template>

<style scoped>
.item-select-item {
  display: flex;
  align-items: center;
  height: 46px;
  gap: 9px;
  padding-inline: 11px;
  font-size: 14px;
  cursor: pointer;
  user-select: none;
}
.item-icon {
  display: grid;
  grid-template: 100% / 100%;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
}
.placeholder {
  width: 16px;
  height: 16px;
  background: var(--menu-muted);
  opacity: 0.65;
  clip-path: polygon(
    50% 0,
    66% 34%,
    100% 50%,
    66% 66%,
    50% 100%,
    34% 66%,
    0 50%,
    34% 34%,
    50% 0,
    50% 25%,
    25% 50%,
    50% 75%,
    75% 50%,
    50% 25%
  );
}
button .item-select-item {
  gap: 7px;
  color: var(--menu-muted);
  font-size: 13px;
}
button .item-icon {
  width: 20px;
  height: 20px;
}
button .tick {
  display: none;
}
.tick {
  flex: none;
  margin-inline-start: auto;
  border: 1px solid color-mix(in oklab, var(--menu-muted) 55%, transparent);
  border-radius: 50%;
  color: transparent;
}
.item-select-item.is-selected {
  background: var(--menu-tint);
  color: var(--menu-accent);
  font-weight: 650;
}
button .item-select-item.is-selected {
  box-shadow: inset 3px 0 var(--menu-accent);
  background: var(--menu-surface);
}
.is-selected .tick {
  background: var(--menu-accent);
  border-color: var(--menu-accent);
  color: var(--menu-surface);
}
@media (hover: hover) {
  .item-select-item:not(.is-selected):hover {
    background: color-mix(in oklab, var(--menu-tint) 60%, transparent);
  }
}
@media (prefers-reduced-motion: no-preference) {
  .item-select-item {
    transition:
      background 190ms var(--menu-ease),
      color 190ms var(--menu-ease),
      box-shadow 230ms var(--menu-ease);
  }
  .tick,
  .item-icon {
    transition:
      transform 280ms var(--menu-spring),
      background 190ms var(--menu-ease);
  }
  .is-selected .item-icon {
    transform: scale(1.08);
  }
  .item-select-item:active .item-icon {
    transform: scale(0.87);
  }
  .tick path {
    stroke-dasharray: 14;
    stroke-dashoffset: 14;
    transition: stroke-dashoffset 280ms var(--menu-ease);
  }
  .is-selected .tick path {
    stroke-dashoffset: 0;
  }
}
@container map-filter (width < 21rem) {
  .item-select-item,
  button .item-select-item {
    padding-inline: 7px;
    gap: 5px;
  }
  .item-icon {
    width: 22px;
    height: 22px;
  }
  button .item-icon {
    width: 17px;
    height: 17px;
  }
}
</style>
