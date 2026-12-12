<script setup lang="ts">
import {
  useElementBounding,
  useElementSize,
  useEventListener,
  useMediaQuery,
  useWindowSize,
} from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import IconRenderer from '@/components/icon-renderer/icon-renderer.vue'
import { useAreaStore } from '@/stores'
import { useAreaItemsStore } from '@/stores/item/area-items'
import { RegularChromeClose } from '@/ui/g-icons'
import type { MarkerThin } from '../../types'
import PanelHandle from '../sider-toolbar/panel-handle.vue'
import MarkerMedia from './marker-media.vue'
import { useMarkerDetail } from './use-marker-detail'

const props = defineProps<{
  marker: MarkerThin
  anchor: [number, number]
  areaCode: string
}>()
const emit = defineEmits<{ dismiss: []; reveal: [availableHeight: number] }>()
const { t } = useI18n()
const titleId = useId()
const areaStore = useAreaStore()
const items = useAreaItemsStore()
const area = computed(() => areaStore.getAreaByCode(props.areaCode)?.name)
const coordinates = computed(() => props.marker.pos.map((n) => Number(n.toFixed(2))).join(', '))
const title = computed(
  () =>
    props.marker.name.trim() ||
    items.byId.get(props.marker.itemIds[0])?.name ||
    t('marker.untitled'),
)
const { detail, refresh, picture, video, reload } = useMarkerDetail(toRef(props, 'marker'))
const content = computed(() => detail.value?.content.trim().split(/(【[^【】\n]+】)/g))
const links = computed(() =>
  detail.value?.items.map(({ itemId, iconId, count }) => ({
    name: items.byId.get(itemId)?.name || t('marker.item', { id: itemId }),
    iconId,
    count,
  })),
)

const stage = useTemplateRef('stage')
const panel = useTemplateRef('panel')
const drag = ref<number | null>(null)
const sheet = useMediaQuery('(width < 36rem) or ((width < 52rem) and (height >= 30rem))')
const bounds = useElementBounding(stage)
const size = useElementSize(panel, undefined, { box: 'border-box' })
const viewport = useWindowSize()
const placement = computed(() => {
  if (sheet.value) return { '--pull': `${drag.value ?? 0}px` }
  const [x, y] = props.anchor
  const px = x - bounds.left.value
  const py = y - bounds.top.value
  const w = size.width.value
  const h = size.height.value
  const left = px > bounds.width.value / 2
  const top = Math.max(0, Math.min(py - h / 2, bounds.height.value - h))
  const outside = x < 0 || y < 0 || x > viewport.width.value || y > viewport.height.value
  return {
    'visibility': outside ? ('hidden' as const) : undefined,
    'left': `${Math.max(0, Math.min(left ? px - w - 36 : px + 36, bounds.width.value - w))}px`,
    'top': `${top}px`,
    '--tip-x': left ? '100%' : '0%',
    '--tip-y': `${Math.max(22, Math.min(py - top, h - 22))}px`,
  }
})

// 在展开面板和旋转屏幕时为点位留出空间，拖图时不干预相机。
watch(
  [sheet, detail, viewport.width],
  ([compact, data], [wasCompact]) => {
    if (data === undefined || !panel.value || !stage.value) return
    if (compact)
      emit('reveal', stage.value.getBoundingClientRect().bottom - panel.value.offsetHeight)
    else if (wasCompact) emit('reveal', viewport.height.value)
  },
  { flush: 'post' },
)

onMounted(() => panel.value?.focus({ preventScroll: true }))
useEventListener(window, 'keydown', (event) => {
  if (event.key !== 'Escape' || event.defaultPrevented || event.repeat || event.isComposing) return
  if (panel.value?.querySelector('dialog[open]')) return
  const target = event.target
  if (
    target !== document.body &&
    !(target instanceof Node && stage.value?.parentElement?.contains(target))
  )
    return
  event.preventDefault()
  emit('dismiss')
})

const copyResult = ref('')
let reset: ReturnType<typeof setTimeout>
async function copyPosition() {
  try {
    await navigator.clipboard.writeText(props.marker.pos.join(','))
    copyResult.value = t('marker.copied')
  } catch {
    copyResult.value = t('marker.copyFailed')
  }
  clearTimeout(reset)
  reset = setTimeout(() => {
    copyResult.value = ''
  }, 1800)
}
onBeforeUnmount(() => clearTimeout(reset))
</script>

<template>
  <div ref="stage" class="marker-stage map-menu-theme" :class="{ sheet }">
    <section
      ref="panel"
      data-marker-popup
      class="marker-panel"
      :class="{ dragging: drag !== null }"
      :style="placement"
      role="dialog"
      :aria-labelledby="titleId"
      tabindex="-1"
    >
      <header>
        <PanelHandle v-if="sheet" v-model="drag" @dismiss="emit('dismiss')" />
        <div class="medallion" aria-hidden="true">
          <IconRenderer
            v-if="Number(marker.icon) > 0"
            :icon-id="Number(marker.icon)"
            class="main-icon"
          >
            <template #empty>✦</template>
            <template #error>✦</template>
          </IconRenderer>
          <span v-else>✦</span>
        </div>
        <div class="heading">
          <h2 :id="titleId">{{ title }}</h2>
          <div v-if="area || marker.isOverlay" class="location">
            <svg
              viewBox="0 0 20 20"
              width="15"
              height="15"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              aria-hidden="true"
            >
              <path d="M16.5 8.4C16.5 13 10 18 10 18S3.5 13 3.5 8.4a6.5 6.5 0 1 1 13 0Z" />
              <circle cx="10" cy="8" r="2.3" />
            </svg>
            <span v-if="area">{{ area }}</span>
            <span v-if="marker.isOverlay">{{ t('marker.underground') }}</span>
          </div>
        </div>
        <button type="button" class="close" :aria-label="t('close')" @click="emit('dismiss')">
          <RegularChromeClose class="size-4" aria-hidden="true" />
        </button>
      </header>
      <div class="body">
        <p v-if="detail === undefined" role="status">{{ t('loading') }}</p>
        <div v-else-if="!detail" class="error" role="status">
          {{ t('marker.unavailable') }}
          <button type="button" @click="reload">{{ t('marker.retry') }}</button>
        </div>
        <template v-else>
          <MarkerMedia
            v-if="picture || video"
            :key="picture"
            :src="picture"
            :video="video"
            :title="title"
          />
          <p v-if="detail.content.trim()" class="description">
            <template v-for="(part, index) in content" :key="index">
              <strong v-if="index % 2">{{ part }}</strong>
              <template v-else>{{ part }}</template>
            </template>
          </p>
          <p v-else-if="!picture && !video" class="empty">{{ t('marker.empty') }}</p>
          <ul
            v-if="
              links?.length && (links.length > 1 || links[0].name !== title || links[0].count > 1)
            "
            class="items"
            :aria-label="t('marker.items')"
          >
            <li v-for="(item, i) in links" :key="i">
              <IconRenderer
                v-if="item.iconId"
                :icon-id="item.iconId"
                class="item-icon"
                aria-hidden="true"
              >
                <template #empty>✦</template>
                <template #error>✦</template>
              </IconRenderer>
              {{ item.name }}
              <span v-if="item.count > 1" :title="t('marker.itemCount')">×{{ item.count }}</span>
            </li>
          </ul>
        </template>
        <div class="meta">
          <span v-if="refresh">
            <svg
              width="15"
              height="15"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <circle cx="10" cy="10" r="8" />
              <path d="M10 5v5l3 2" />
            </svg>
            {{ refresh }}
          </span>
          <span class="id">ID {{ marker.id }}</span>
        </div>
        <button
          type="button"
          class="copy"
          :aria-label="t('marker.copy')"
          :aria-description="marker.pos.join(', ')"
          @click="copyPosition"
        >
          <span class="coordinates" :title="marker.pos.join(', ')">{{ coordinates }}</span>
          <span aria-live="polite">{{ copyResult || t('marker.copy') }}</span>
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            aria-hidden="true"
          >
            <rect x="7" y="7" width="10" height="11" rx="2" />
            <path d="M12 5V4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2" />
          </svg>
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.marker-stage {
  --gold: #ffdf9d;
  --safe-bottom: max(env(safe-area-inset-bottom), var(--map-viewport-bottom, 0px));
  position: absolute;
  inset: calc(14px + env(safe-area-inset-top) + var(--map-viewport-top, 0px))
    calc(14px + env(safe-area-inset-right)) calc(14px + var(--safe-bottom))
    calc(110px + env(safe-area-inset-left));
  z-index: 2;
  pointer-events: none;
}
/* 任务按钮在窄屏右上角，桌面端右下角。给靠右展开的卡片留出操作空间。 */
@container genshin-map (width < 52rem) {
  .marker-stage:not(.sheet) {
    top: calc(66px + env(safe-area-inset-top) + var(--map-viewport-top, 0px));
  }
}
@container genshin-map (52rem <= width < 76rem) {
  .marker-stage {
    bottom: calc(70px + var(--safe-bottom));
  }
}
.marker-panel {
  position: absolute;
  display: flex;
  flex-direction: column;
  inline-size: min(23rem, 50% - 36px);
  max-block-size: min(100%, 37rem);
  border: 1px solid #f8e0ac;
  border-radius: 20px;
  box-shadow:
    0 12px 32px #06142e52,
    0 2px 6px #07122633;
  background: var(--menu-paper);
  pointer-events: auto;
  overflow-wrap: anywhere;
  outline: none;
  isolation: isolate;
}
.marker-panel::before {
  content: '';
  position: absolute;
  z-index: -1;
  top: var(--tip-y);
  left: var(--tip-x);
  width: 16px;
  height: 16px;
  background: #f8e0ac;
  transform: translate(-50%, -50%) rotate(45deg);
}
header {
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  gap: 12px;
  padding: 14px 10px 14px 16px;
  border-block-end: 2px solid var(--gold);
  border-radius: 19px 19px 0 0;
  background:
    linear-gradient(90deg, #354965 10%, #293a55c9 48%, #2534503d 82%),
    url('../sider-toolbar/star-chart.svg') right center / auto 100% no-repeat,
    linear-gradient(125deg, #354965, #24334d 65%, #202b42);
  color: #fff9ec;
}
.medallion {
  flex: none;
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  border: 2px solid #ffe6ad;
  border-radius: 50%;
  box-shadow:
    0 0 0 2px #202f48,
    0 0 0 3px #ffe6ad69;
  background: radial-gradient(#fffbe8, #e4c38d);
  color: #69512b;
  font-size: 25px;
}
.main-icon {
  width: 36px;
  height: 36px;
  text-align: center;
}
.heading {
  min-width: 0;
  max-height: 26dvh;
  overflow-y: auto;
  scrollbar-width: thin;
  overscroll-behavior: contain;
}
h2 {
  font-size: 18px;
  font-weight: 650;
  line-height: 1.35;
  text-shadow: 0 1px 4px #152038;
}
.location,
.meta,
.meta span,
.copy,
.items,
.items li,
.error {
  display: flex;
  align-items: center;
  gap: 6px;
}
.location {
  margin-top: 3px;
  color: var(--gold);
  font-size: 13px;
}
.location span + span::before {
  content: '·';
  margin-right: 6px;
}
button:not([data-panel-handle]) {
  min-height: 44px;
  cursor: pointer;
  touch-action: manipulation;
}
.close {
  flex: none;
  display: grid;
  place-items: center;
  width: 44px;
  margin-inline-start: auto;
  border-radius: 50%;
  background: radial-gradient(circle closest-side, #fff1d311 65%, #ffe1a869 68%, transparent 73%);
}
.body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  padding: 14px;
  overflow-y: auto;
  overscroll-behavior: contain;
  border-radius: 0 0 19px 19px;
  scrollbar-width: thin;
  scrollbar-color: var(--menu-line) transparent;
  background: var(--menu-paper);
}
.body > * {
  flex: none;
}
.description {
  padding-inline: 2px;
  font-size: 15px;
  line-height: 1.7;
  white-space: pre-wrap;
}
strong {
  font-weight: 650;
  color: var(--menu-accent);
}
.error {
  justify-content: space-between;
}
.error button {
  border-radius: 12px;
  padding-inline: 12px;
  background: var(--menu-tint);
  color: var(--menu-accent);
  font-weight: 600;
}
.items {
  flex-wrap: wrap;
  list-style: none;
  padding: 0;
}
.items li {
  padding: 3px 9px 3px 5px;
  border: 1px solid var(--menu-line);
  border-radius: 10px;
  background: var(--menu-surface);
  font-size: 13px;
}
.item-icon {
  width: 24px;
  height: 24px;
}
.items span,
.empty,
.meta {
  color: var(--menu-muted);
}
.meta {
  flex-wrap: wrap;
  font-size: 12px;
  padding-inline: 2px;
}
.id {
  margin-inline-start: auto;
  font-variant-numeric: tabular-nums;
}
.copy {
  width: 100%;
  background: var(--menu-surface);
  color: var(--menu-accent);
  border: 1px solid var(--menu-line);
  border-radius: 12px;
  padding: 6px 12px;
  font-weight: 600;
  font-size: 13px;
}
.coordinates {
  margin-inline-end: auto;
  min-width: 0;
  color: var(--menu-ink);
  font:
    14px/1.4 Consolas,
    monospace;
  text-align: start;
}
.copy span[aria-live] {
  flex: none;
}
.copy svg {
  flex: none;
}
button:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -3px;
}
@container genshin-map (height < 30rem) {
  .marker-stage {
    left: calc(88px + env(safe-area-inset-left));
  }
  header {
    padding-block: 8px;
    gap: 9px;
  }
  h2 {
    font-size: 16px;
  }
}
@container genshin-map (height < 38rem) {
  .body {
    padding: 10px;
    gap: 9px;
  }
  .description {
    font-size: 14px;
    line-height: 1.55;
  }
}
.sheet {
  inset-inline: calc(10px + env(safe-area-inset-left)) calc(10px + env(safe-area-inset-right));
  bottom: calc(86px + var(--safe-bottom));
  display: grid;
  place-items: end center;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
}
.sheet .marker-panel {
  position: relative;
  width: min(100%, 28rem);
  max-block-size: min(100%, 59dvh);
  transform: translateY(var(--pull));
}
.sheet .marker-panel::before {
  display: none;
}
.sheet header {
  padding-block: 19px 11px;
}
.sheet :deep([data-panel-handle]) {
  display: block;
}
@media (hover: hover) {
  .close:hover {
    color: var(--gold);
    transform: rotate(90deg);
  }
  .copy:hover,
  .error button:hover {
    box-shadow: inset 0 0 0 1px currentColor;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .marker-panel {
    animation: appear 220ms var(--menu-ease);
    transform-origin: var(--tip-x) var(--tip-y);
  }
  .sheet .marker-panel {
    animation-name: slide;
  }
  .sheet .marker-panel:not(.dragging) {
    transition: transform 320ms var(--menu-spring);
  }
  button {
    transition:
      transform 290ms var(--menu-spring),
      box-shadow 180ms var(--menu-ease);
  }
  button:not([data-panel-handle]):active {
    transform: scale(0.96);
  }
  @keyframes appear {
    from {
      opacity: 0;
      scale: 0.9;
    }
  }
  @keyframes slide {
    from {
      opacity: 0;
      translate: 0 36px;
    }
  }
}
</style>
