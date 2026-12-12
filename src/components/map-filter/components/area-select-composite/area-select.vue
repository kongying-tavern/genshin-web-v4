<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import type { AreaVo } from '@/api/services/main/globals'
import { RegularChevronRight } from '@/ui/g-icons'
import AreaSelectPanel from './area-select-panel.vue'
import { useAreaIcon } from './use-area-icon'

const isExpanded = defineModel<boolean>('expanded', { default: false })
const selectedAreaCode = defineModel<string | undefined>('modelValue', {
  required: false,
  default: '',
})

const props = defineProps<{
  areaSource: AreaVo[]
  loading: boolean
  selectedParent?: AreaVo
  selectedChild?: AreaVo
}>()

const { t } = useI18n()
const panelId = useId()
const areaSelect = useTemplateRef('areaSelect')
const trigger = useTemplateRef<HTMLButtonElement>('trigger')
const getAreaIcon = useAreaIcon()
const areaIcon = computed(
  () => getAreaIcon(props.selectedChild) ?? getAreaIcon(props.selectedParent),
)

const collapse = async () => {
  isExpanded.value = false
  await nextTick()
  trigger.value?.focus({ preventScroll: true })
}

const toggle = () => {
  if (isExpanded.value) {
    void collapse()
  } else {
    isExpanded.value = true
  }
}

useEventListener(document, 'keydown', (event) => {
  if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || !isExpanded.value) {
    return
  }
  const button = trigger.value
  if (!button?.getClientRects().length || areaSelect.value?.closest('[inert]')) return

  const scope = button.closest('[data-genshin-map]') ?? areaSelect.value
  const target = event.target
  if (target !== document.body && target !== document.documentElement) {
    if (!(target instanceof Node && scope?.contains(target))) return
  }

  event.preventDefault()
  if (!event.repeat) void collapse()
})

const handleSelectChild = (area: AreaVo) => {
  selectedAreaCode.value = area.code
  void collapse()
}
</script>

<template>
  <div ref="areaSelect" class="area-select">
    <button
      ref="trigger"
      type="button"
      class="area-trigger"
      :aria-expanded="isExpanded"
      :aria-controls="panelId"
      :inert="isExpanded"
      @click="toggle"
    >
      <span class="area-icon" aria-hidden="true">
        <span
          v-if="areaIcon"
          class="size-7 bg-current"
          :style="{ mask: `url(${areaIcon}) center / contain no-repeat` }"
        />
        <svg
          v-else
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
        >
          <path d="M19.5 10c0 5.3-7.5 12-7.5 12S4.5 15.3 4.5 10a7.5 7.5 0 1 1 15 0Z" />
          <circle cx="12" cy="10" r="2.75" />
        </svg>
      </span>
      <span class="area-name truncate" :title="selectedChild?.name">
        <template v-if="selectedChild">
          <span
            v-if="selectedParent && selectedParent.name !== selectedChild.name"
            class="area-parent"
          >
            {{ selectedParent.name }} <RegularChevronRight class="size-3" aria-hidden="true" />
          </span>
          {{ selectedChild.name }}
        </template>
        <template v-else>{{ t('sider.filter.area.select') }}</template>
      </span>
      <span class="change-area">{{ t('sider.filter.area.change') }}</span>
      <RegularChevronRight class="area-arrow size-3.5 shrink-0" aria-hidden="true" />
    </button>
    <AreaSelectPanel
      :id="panelId"
      :open="isExpanded"
      :area-source="props.areaSource"
      :loading="props.loading"
      :selected-parent-id="selectedParent?.id"
      :selected-child-id="selectedChild?.id"
      @cancel="collapse"
      @select-child="handleSelectChild"
    />
  </div>
</template>

<style scoped>
.area-select {
  flex: none;
  padding-bottom: 9px;
}

.area-trigger {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  min-height: 48px;
  padding: 4px 12px 4px 6px;
  border-radius: 12px;
  color: var(--menu-ink);
  cursor: pointer;
  background: color-mix(in oklab, var(--menu-line) 45%, transparent);
}

.area-trigger:focus-visible {
  outline: 2px solid var(--menu-accent);
}
.area-icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  color: var(--menu-accent);
  background: var(--menu-surface);
  box-shadow: 0 1px 3px #11244213;
}

.area-name {
  margin-right: auto;
  font-size: 16px;
  font-weight: 650;
}
.area-parent {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-right: 4px;
  color: var(--menu-muted);
  font-size: 14px;
  font-weight: 500;
}
.change-area {
  flex: none;
  font-size: 13px;
  font-weight: 600;
  color: var(--menu-accent);
}
.area-arrow {
  color: var(--menu-accent);
}

@media (hover: hover) {
  .area-trigger:hover {
    background: var(--menu-tint);
  }
}
@media (prefers-reduced-motion: no-preference) {
  .area-trigger {
    transition:
      background 220ms var(--menu-ease),
      transform 230ms var(--menu-spring);
  }
  .area-trigger:active {
    transform: scale(0.975);
  }
  .area-arrow {
    transition: transform 240ms var(--menu-spring);
  }
  .area-trigger:hover .area-arrow {
    transform: translateX(3px);
  }
}
@container map-filter (width < 19rem) {
  .area-parent {
    display: none;
  }
}
@container map-filter (height < 18rem) {
  .area-select {
    height: 0;
    padding-bottom: 0;
  }
  .area-trigger {
    position: relative;
    width: calc(40% - 5px);
    min-height: 44px;
    padding-inline: 8px;
  }
  .area-icon,
  .area-parent,
  .change-area {
    display: none;
  }
  .area-name {
    font-size: 14px;
  }
}
</style>
