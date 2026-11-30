<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import RegularChromeClose from '@/ui/g-icons/regular-chrome-close.vue'
import RegularFilter from '@/ui/g-icons/regular-filter.vue'
import RegularLocale from '@/ui/g-icons/regular-locale.vue'
import RegularLocation from '@/ui/g-icons/regular-location.vue'
import RegularSetting from '@/ui/g-icons/regular-setting.vue'
import SiderButton from './sider-button.vue'

const menuItems = [
  { key: 'filter', icon: RegularFilter },
  { key: 'track', icon: RegularLocation },
  { key: 'locale', icon: RegularLocale },
  { key: 'setting', icon: RegularSetting },
] as const

type MenuKey = (typeof menuItems)[number]['key']

const { t } = useI18n()
const slots = useSlots()
const id = useId()
const activeMenu = ref<MenuKey | null>(null)
const settingsOpened = ref(false)
const toolbar = useTemplateRef('toolbar')
let trigger: HTMLButtonElement | undefined

function closeMenu() {
  activeMenu.value = null
  trigger?.focus({ preventScroll: true })
  trigger = undefined
}

function toggleMenu(key: MenuKey, event: MouseEvent) {
  if (activeMenu.value === key) {
    closeMenu()
    return
  }

  trigger = event.currentTarget as HTMLButtonElement
  activeMenu.value = key
  if (key === 'setting') settingsOpened.value = true
}

useEventListener(window, 'keydown', (event) => {
  const target = event.target
  if (
    event.key === 'Escape' &&
    activeMenu.value &&
    !event.defaultPrevented &&
    !event.isComposing &&
    !event.repeat &&
    (target === document.body ||
      target === document.documentElement ||
      (target instanceof Node && toolbar.value?.parentElement?.contains(target)))
  ) {
    event.preventDefault()
    closeMenu()
  }
})
</script>

<template>
  <div ref="toolbar" class="sider-toolbar">
    <nav class="sider-nav" :aria-label="t('map.menu')">
      <SiderButton
        v-for="{ key, icon } in menuItems"
        :key="key"
        :icon="icon"
        :label="t(key)"
        :disabled="!slots[key]"
        :aria-expanded="activeMenu === key"
        :aria-controls="slots[key] ? `${id}-${key}` : undefined"
        @click="toggleMenu(key, $event)"
      />
    </nav>

    <template v-for="{ key } in menuItems" :key="key">
      <section
        v-if="slots[key]"
        v-show="key === activeMenu"
        :id="`${id}-${key}`"
        :inert="key !== activeMenu"
        :aria-labelledby="`${id}-${key}-title`"
        class="sider-panel"
        :class="`sider-panel--${key}`"
      >
        <header class="sider-panel-header">
          <h2 :id="`${id}-${key}-title`">{{ t(key) }}</h2>
          <button
            type="button"
            class="sider-panel-close"
            :aria-label="t('close')"
            @click="closeMenu"
          >
            <RegularChromeClose class="size-5" aria-hidden="true" />
          </button>
        </header>
        <div class="sider-panel-body">
          <Suspense>
            <slot v-if="key !== 'setting' || settingsOpened" :name="key" />
            <template #fallback>
              <p class="px-2 py-1" role="status">{{ t('loading') }}</p>
            </template>
          </Suspense>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.sider-toolbar {
  --menu-safe-bottom: max(0px, calc(env(safe-area-inset-bottom) - var(--map-viewport-bottom, 0px)));
  position: absolute;
  inset: var(--map-viewport-top, 0px) 0 var(--map-viewport-bottom, 0px);
  z-index: 1;
  display: grid;
  grid-template: minmax(0, 1fr) / 64px 376px;
  align-items: start;
  gap: 12px;
  padding: calc(16px + env(safe-area-inset-top)) calc(16px + env(safe-area-inset-right))
    calc(16px + var(--menu-safe-bottom)) calc(16px + env(safe-area-inset-left));
  pointer-events: none;
  color: var(--gl-9);
  font-size: 14px;
}

.sider-nav,
.sider-panel {
  max-block-size: 100%;
  min-inline-size: 0;
  border: 1px solid var(--gl-3);
  border-radius: 20px;
  background: var(--gl-0);
  box-shadow: 0 2px 8px rgb(0 0 0 / 18%);
  pointer-events: auto;
}

.sider-nav {
  grid-area: 1 / 1;
  display: flex;
  flex-direction: column;
  padding: 5px;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: none;
}

.sider-panel {
  --panel-enter-x: -6px;
  --panel-enter-y: 0px;
  grid-area: 1 / 2;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.sider-panel--filter {
  block-size: 34rem;
}

.sider-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex: none;
  padding: 2px 4px 2px 14px;
  border-bottom: 1px solid var(--gl-2);
}

.sider-panel-header h2 {
  font-size: 1.125rem;
  font-weight: 700;
}

.sider-panel-close {
  display: grid;
  flex: none;
  place-items: center;
  inline-size: 44px;
  block-size: 44px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.sider-panel-close:hover {
  background: var(--gl-1);
}

.sider-panel-close:focus-visible {
  outline: 2px solid var(--color-brand-6);
  outline-offset: -2px;
}

.sider-panel-body {
  display: flex;
  flex: auto;
  flex-direction: column;
  min-block-size: 0;
  padding: 4px;
  overflow: auto;
  overscroll-behavior: contain;
}

@container genshin-map (width < 52rem) {
  .sider-toolbar {
    grid-template: minmax(0, 1fr) auto / minmax(0, 1fr);
    gap: 8px;
    padding: calc(12px + env(safe-area-inset-top)) calc(12px + env(safe-area-inset-right))
      calc(12px + var(--menu-safe-bottom)) calc(12px + env(safe-area-inset-left));
  }

  .sider-nav {
    grid-area: 2 / 1;
    justify-self: center;
    flex-direction: row;
    max-inline-size: 100%;
  }

  .sider-panel {
    --panel-enter-x: 0px;
    --panel-enter-y: 8px;
    grid-area: 1 / 1;
    align-self: end;
  }

  .sider-panel--filter,
  .sider-panel--setting {
    max-block-size: min(100%, var(--map-menu-panel-limit, 66.667dvh));
  }

  .sider-panel-header {
    justify-content: flex-start;
    gap: 6px;
    padding-inline: 4px;
  }

  .sider-panel-close {
    order: -1;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .sider-panel {
    animation: sider-panel-enter 150ms ease-out;
  }
}

@keyframes sider-panel-enter {
  from {
    opacity: 0;
    transform: translate(var(--panel-enter-x), var(--panel-enter-y));
  }
}
</style>
