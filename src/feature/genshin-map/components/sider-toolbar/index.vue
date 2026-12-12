<script setup lang="ts">
import { useEventListener, usePrevious } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import '@/styles/map-menu.css'
import RegularChromeClose from '@/ui/g-icons/regular-chrome-close.vue'
import PanelHandle from './panel-handle.vue'
import SiderButton from './sider-button.vue'

const menuItems = ['filter', 'track', 'locale', 'setting'] as const
type MenuKey = (typeof menuItems)[number]

const { t } = useI18n()
const slots = useSlots()
const id = useId()
const activeMenu = ref<MenuKey | null>(null)
const previousMenu = usePrevious(activeMenu)
const settingsOpened = ref(false)
const toolbar = useTemplateRef('toolbar')
const drag = ref<number | null>(null)
let trigger: HTMLButtonElement | undefined

function closeMenu(restoreFocus = true) {
  activeMenu.value = null
  drag.value = null
  if (restoreFocus) trigger?.focus({ preventScroll: true })
  trigger = undefined
}

defineExpose({ activeMenu, dismiss: () => closeMenu(false) })

function toggleMenu(key: MenuKey, event: MouseEvent) {
  if (activeMenu.value === key) {
    closeMenu()
    return
  }
  trigger = event.currentTarget as HTMLButtonElement
  drag.value = null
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
  <div
    ref="toolbar"
    class="sider-toolbar map-menu-theme"
    :class="{ 'is-open': activeMenu, 'is-switching': activeMenu && previousMenu }"
  >
    <nav class="sider-nav" :aria-label="t('map.menu')">
      <div class="nav-track" :style="{ '--count': menuItems.length }">
        <Transition name="highlight">
          <span
            v-if="activeMenu"
            class="nav-highlight"
            aria-hidden="true"
            :style="{ '--index': menuItems.indexOf(activeMenu) }"
          />
        </Transition>
        <SiderButton
          v-for="key in menuItems"
          :key="key"
          :icon="key"
          :label="t(key)"
          :disabled="!slots[key]"
          :aria-expanded="activeMenu === key"
          :aria-controls="slots[key] ? `${id}-${key}` : undefined"
          @click="toggleMenu(key, $event)"
        />
      </div>
    </nav>

    <template v-for="key in menuItems" :key="key">
      <section
        v-if="slots[key]"
        :id="`${id}-${key}`"
        :inert="key !== activeMenu"
        :aria-label="t(key)"
        class="sider-panel"
        :class="[
          `sider-panel--${key}`,
          { dragging: key === activeMenu && drag !== null, leaving: key === previousMenu },
        ]"
        :style="key === activeMenu && drag !== null ? { '--pull': `${drag}px` } : undefined"
      >
        <header class="sider-panel-header">
          <svg
            class="compass"
            width="34"
            height="34"
            viewBox="0 0 40 40"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="20" cy="20" r="14.5" stroke="currentColor" stroke-width="1.2" />
            <path d="M8 8l24 24M8 32 32 8" stroke="currentColor" />
            <path
              d="M20 0l4.4 15.6L40 20l-15.6 4.4L20 40l-4.4-15.6L0 20l15.6-4.4Z"
              fill="currentColor"
            />
            <path d="m20 11 3 6 6 3-6 3-3 6-3-6-6-3 6-3Z" fill="#283852" />
            <circle cx="20" cy="20" r="2" fill="currentColor" />
          </svg>
          <h2>{{ t(`sider.panel.${key}`) }}</h2>
          <PanelHandle v-if="key === activeMenu" v-model="drag" @dismiss="closeMenu" />
          <button
            type="button"
            class="sider-panel-close"
            :aria-label="t('close')"
            @click="closeMenu()"
          >
            <RegularChromeClose class="size-4" aria-hidden="true" />
          </button>
        </header>
        <div class="sider-panel-body">
          <Suspense v-if="key !== 'setting' || settingsOpened">
            <slot :name="key" />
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
  --menu-gold: #ffdf9d;
  --menu-night: linear-gradient(125deg, #354965, #24334d 65%, #202b42);
  position: absolute;
  inset: var(--map-viewport-top, 0px) 0 var(--map-viewport-bottom, 0px);
  z-index: 1;
  display: grid;
  grid-template: minmax(0, 1fr) / 76px min(398px, 48%);
  align-items: start;
  gap: 14px;
  padding: calc(20px + env(safe-area-inset-top)) calc(20px + env(safe-area-inset-right))
    calc(20px + var(--menu-safe-bottom)) calc(20px + env(safe-area-inset-left));
  pointer-events: none;
}

.sider-nav,
.sider-panel {
  max-block-size: 100%;
  min-inline-size: 0;
  border: 1px solid #fae4b6ad;
  border-radius: 21px;
  box-shadow:
    0 10px 32px #07122640,
    0 2px 6px #07122633;
  pointer-events: auto;
}

.sider-nav {
  grid-area: 1 / 1;
  z-index: 2;
  padding: 6px;
  background: var(--menu-night);
  overflow: auto;
  scrollbar-width: none;
  overscroll-behavior: contain;
}

.nav-track {
  position: relative;
  display: flex;
  flex-direction: column;
  block-size: calc(var(--count) * 66px);
}

.nav-highlight {
  position: absolute;
  inset: 0;
  pointer-events: none;
  height: calc(100% / var(--count));
  border-radius: 16px;
  background: linear-gradient(145deg, #fff2ca, var(--menu-gold));
  box-shadow:
    inset 0 0 0 1px #fff4db,
    0 3px 10px #111a2c42;
  translate: 0 calc(var(--index) * 100%);
  scale: 0.96;
}

.sider-panel {
  --away-x: -32px;
  --away-y: 0px;
  grid-area: 1 / 2;
  display: flex;
  flex-direction: column;
  background: var(--menu-paper);
  overflow: hidden;
  transform: translate(0, var(--pull, 0px));
}

.sider-panel--filter {
  block-size: 39rem;
}
.sider-panel--setting {
  block-size: 45rem;
}

.sider-panel[inert] {
  visibility: hidden;
  opacity: 0;
  pointer-events: none;
  transform: translate(var(--away-x), var(--away-y));
}

.sider-panel:not([inert]) {
  z-index: 1;
}

/* Panels follow the navigation order. Keep each one on its side of the active panel. */
.is-open .sider-panel[inert] {
  --switch-offset: -32px;
  transform: translateY(var(--switch-offset));
}
.sider-panel:not([inert]) ~ .sider-panel[inert] {
  --switch-offset: 32px;
}

.sider-panel-header {
  position: relative;
  display: flex;
  align-items: center;
  flex: none;
  gap: 11px;
  min-height: 60px;
  padding: 0 9px 0 16px;
  background:
    url('./star-chart.svg') right center / auto 100% no-repeat,
    var(--menu-night);
  color: #fff9ec;
  border-bottom: 2px solid var(--menu-gold);
  user-select: none;
}

.compass {
  color: var(--menu-gold);
}
.sider-panel-header h2 {
  font-size: 18px;
  font-weight: 650;
  letter-spacing: 0.055em;
}
.sider-panel-close {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  margin-inline-start: auto;
  cursor: pointer;
  border-radius: 50%;
  background: radial-gradient(circle closest-side, #fff1d311 65%, #ffe1a869 68%, transparent 73%);
}

.sider-panel-header button:focus-visible {
  outline: 2px solid var(--menu-gold);
  outline-offset: -3px;
}

.sider-panel-body {
  display: flex;
  flex: auto;
  flex-direction: column;
  min-block-size: 0;
  padding: 12px 14px 14px;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--menu-line) transparent;
}

/* Short landscape screens leave more usable map space with a compact side rail. */
@container genshin-map (width >= 36rem) and (height < 30rem) {
  .sider-toolbar {
    grid-template-columns: 68px min(380px, 54%);
    gap: 8px;
    padding: calc(10px + env(safe-area-inset-top)) calc(10px + env(safe-area-inset-right))
      calc(10px + var(--menu-safe-bottom)) calc(10px + env(safe-area-inset-left));
  }
  .nav-track {
    block-size: calc(var(--count) * 55px);
  }
  .sider-panel-header {
    min-height: 48px;
  }
  .sider-panel-body {
    padding: 8px 10px;
  }
}

@container genshin-map (width < 36rem) or ((width < 52rem) and (height >= 30rem)) {
  .sider-toolbar {
    grid-template: minmax(0, 1fr) auto / minmax(0, 1fr);
    justify-items: center;
    gap: 10px;
    padding: calc(10px + env(safe-area-inset-top)) calc(10px + env(safe-area-inset-right))
      calc(10px + var(--menu-safe-bottom)) calc(10px + env(safe-area-inset-left));
  }
  .sider-nav {
    grid-area: 2 / 1;
    inline-size: min(100%, 22rem);
    padding: 4px;
  }
  .nav-track {
    flex-direction: row;
    block-size: 56px;
  }
  .nav-highlight {
    width: calc(100% / var(--count));
    height: 100%;
    translate: calc(var(--index) * 100%) 0;
  }
  .sider-panel {
    --away-x: 0px;
    --away-y: 154px;
    grid-area: 1 / 1;
    inline-size: min(100%, 30rem);
    align-self: end;
  }
  .is-open .sider-panel[inert] {
    transform: translateX(var(--switch-offset));
  }
  .sider-panel--filter,
  .sider-panel--setting {
    max-block-size: min(100%, var(--map-menu-panel-limit, 66.667dvh));
  }
  .sider-panel-header {
    min-height: 54px;
    padding: 6px 12px 0 6px;
    gap: 5px;
    background-size:
      auto 85%,
      auto;
    background-position:
      right bottom,
      center;
  }
  .sider-panel-header :deep([data-panel-handle]) {
    display: block;
  }
  .sider-panel-header h2 {
    font-size: 16px;
    letter-spacing: 0;
  }
  .compass {
    order: 1;
    margin-inline-start: auto;
    width: 29px;
  }
  .sider-panel-close {
    order: -1;
    margin-inline-start: 0;
  }
  .sider-panel-body {
    padding: 9px 10px 10px;
  }
}

@media (hover: hover) {
  .sider-panel-close:hover {
    color: var(--menu-gold);
    transform: rotate(90deg);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .nav-highlight {
    transition:
      translate 360ms cubic-bezier(0.22, 1.12, 0.36, 1),
      scale 300ms var(--menu-spring),
      opacity 150ms var(--menu-ease);
  }
  .highlight-enter-from,
  .highlight-leave-to {
    opacity: 0;
    scale: 0.8;
  }
  .highlight-leave-active {
    transition-duration: 145ms;
  }
  .sider-panel:not([inert], .dragging) {
    transition:
      opacity 200ms var(--menu-ease),
      transform 400ms cubic-bezier(0.2, 1.08, 0.32, 1);
  }
  .is-switching .sider-panel:not([inert], .dragging) {
    transition:
      opacity 260ms cubic-bezier(0.33, 0, 0.3, 1),
      transform 360ms cubic-bezier(0.25, 0.65, 0.3, 1);
  }
  /* Unrelated hidden panels must change sides immediately, even during rapid switches. */
  .sider-panel.leaving {
    transition:
      opacity 155ms cubic-bezier(0.4, 0, 0.8, 0.3),
      transform 200ms cubic-bezier(0.47, 0, 0.75, 0.4),
      visibility 0s 200ms;
  }
  .is-switching .sider-panel.leaving {
    transition:
      opacity 180ms ease-in-out,
      transform 200ms ease-out,
      visibility 0s 200ms;
  }
  /* Stagger the titles so they never read as a single line during a horizontal switch. */
  .is-open .sider-panel-header h2 {
    transition: opacity 150ms 75ms var(--menu-ease);
  }
  .is-open [inert] > .sider-panel-header h2 {
    opacity: 0;
    transition: opacity 75ms ease-in;
  }
  .sider-panel-body {
    transition:
      opacity 220ms 55ms var(--menu-ease),
      transform 340ms 40ms var(--menu-ease);
  }
  .sider-toolbar:not(.is-open) [inert] > .sider-panel-body {
    transform: translateY(7px);
  }
  [inert] > .sider-panel-body {
    opacity: 0;
    transition: opacity 115ms var(--menu-ease);
  }
  .compass {
    transition: transform 560ms var(--menu-spring);
  }
  [inert] .compass {
    transform: rotate(-70deg);
  }
  .sider-panel-close {
    transition:
      transform 340ms var(--menu-spring),
      color 180ms var(--menu-ease);
  }
  .sider-panel-close:active {
    transform: scale(0.86);
    transition-duration: 90ms;
  }
}
</style>
