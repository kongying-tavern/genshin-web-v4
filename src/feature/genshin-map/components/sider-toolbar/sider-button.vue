<script setup lang="ts">
defineProps<{ icon: 'filter' | 'track' | 'locale' | 'setting'; label: string }>()
</script>

<template>
  <button type="button" class="sider-button">
    <svg
      width="25"
      height="25"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <g v-if="icon === 'filter'">
        <path d="M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11" />
        <circle cx="10" cy="6" r="2" />
        <circle cx="16" cy="12" r="2" />
        <circle cx="8" cy="18" r="2" />
      </g>
      <g v-else-if="icon === 'track'">
        <path d="M19.5 10c0 5.3-7.5 12-7.5 12S4.5 15.3 4.5 10a7.5 7.5 0 1 1 15 0Z" />
        <circle cx="12" cy="10" r="2.75" />
      </g>
      <g v-else-if="icon === 'locale'">
        <circle cx="12" cy="12" r="9.5" />
        <ellipse cx="12" cy="12" rx="4" ry="9.5" />
        <path d="M2.5 12h19" />
      </g>
      <g v-else>
        <path
          d="m9.5 4 .6-1.9h3.8l.6 1.9 2.8 1.6 2-.4 1.9 3.3-1.4 1.5v4l1.4 1.5-1.9 3.3-2-.4-2.8 1.6-.6 1.9h-3.8L9.5 20l-2.8-1.6-2 .4-1.9-3.3L4.2 14v-4L2.8 8.5l1.9-3.3 2 .4Z"
        />
        <circle cx="12" cy="12" r="3.4" />
      </g>
    </svg>
    <span>{{ label }}</span>
  </button>
</template>

<style scoped>
.sider-button {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-block-size: 52px;
  min-inline-size: 52px;
  padding: 0;
  border: 0;
  border-radius: 13px;
  background: transparent;
  color: #f6f2e7;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.25;
  cursor: pointer;
  touch-action: manipulation;
}

.sider-button[aria-expanded='true'] {
  color: #243049;
}
.sider-button:disabled {
  color: #96a1b5;
  cursor: default;
}
.sider-button:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -4px;
}

@media (hover: hover) {
  .sider-button:enabled[aria-expanded='false']:hover {
    background: #ffffff15;
    color: #ffe4ac;
  }
  .sider-button:enabled:hover svg {
    transform: translateY(-2px);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .sider-button {
    transition:
      background 180ms var(--menu-ease),
      color 180ms var(--menu-ease),
      transform 240ms var(--menu-spring);
  }
  .sider-button svg {
    transition: transform 320ms var(--menu-spring);
  }
  .sider-button:enabled:active {
    transform: scale(0.91);
    transition-duration: 85ms;
  }
}
</style>
