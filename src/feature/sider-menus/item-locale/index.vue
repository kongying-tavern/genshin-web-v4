<script setup lang="ts">
import { ListboxContent, ListboxItem, ListboxRoot } from 'reka-ui'
import { useI18n } from 'vue-i18n'
import { useSettingStore } from '@/stores/setting'
import { RegularSearch } from '@/ui/g-icons'

const settings = useSettingStore()
const { t } = useI18n({ useScope: 'global' })
const canEdit = computed(() => settings.canEdit('app.locale'))
const error = computed(() => settings.errorFor('app.locale'))

const locales: { label: string; value: I18nType.Locale }[] = [
  { label: '简体中文', value: 'zh-CN' },
  { label: 'English (US)', value: 'en-US' },
  { label: 'English', value: 'en' },
]

const searchQuery = ref('')

const visibleLocales = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return locales

  return locales.filter((x) => {
    const label = x.label.toLowerCase()
    const value = x.value.toLowerCase()
    return label.includes(q) || value.includes(q)
  })
})
</script>

<template>
  <div class="locale-menu">
    <label class="menu-search">
      <RegularSearch class="size-4 shrink-0" aria-hidden="true" />
      <input
        v-model="searchQuery"
        type="text"
        inputmode="search"
        autocomplete="off"
        spellcheck="false"
        :aria-label="t('sider.locale.search.placeholder')"
        :placeholder="t('sider.locale.search.placeholder')"
      />
    </label>
    <ListboxRoot :model-value="settings.locale" :disabled="!canEdit">
      <ListboxContent class="locale-list" :aria-label="t('locale')">
        <ListboxItem
          v-for="item in visibleLocales"
          :key="item.value"
          :value="item.value"
          class="locale-item"
          @select.prevent="settings.set('app.locale', item.value)"
        >
          <span :lang="item.value">{{ item.label }}</span>
          <span class="locale-code">{{ item.value }}</span>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
            <path
              d="m3 9 4 4 8-8"
              stroke="currentColor"
              stroke-width="2.25"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </ListboxItem>
        <p v-if="!visibleLocales.length" role="status" class="locale-empty">
          {{ t('sider.locale.list.empty') }}
        </p>
      </ListboxContent>
    </ListboxRoot>
    <button
      type="button"
      class="locale-reset"
      :disabled="!canEdit || settings.isInherited('app.locale')"
      @click="settings.reset('app.locale')"
    >
      {{ t(settings.ownerId === 'device' ? 'sider.locale.reset' : 'sider.locale.inherit') }}
    </button>
    <p v-if="error" role="status">{{ error }}</p>
  </div>
</template>

<style scoped>
.locale-menu {
  display: grid;
  flex: none;
  gap: 10px;
}
.locale-list {
  display: grid;
  gap: 2px;
  padding: 5px;
  border-radius: 14px;
  background: var(--menu-surface);
  box-shadow: 0 1px 3px rgb(20 27 41 / 6%);
}
.locale-item {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 50px;
  padding-inline: 13px;
  border-radius: 10px;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
}
.locale-code {
  margin-left: auto;
  font-size: 13px;
  font-weight: 400;
  color: var(--menu-muted);
}
.locale-item svg {
  opacity: 0;
  transform: scale(0.4);
}
.locale-item[aria-selected='true'] {
  background: var(--menu-tint);
  color: var(--menu-accent);
}
.locale-item[aria-selected='true'] svg {
  opacity: 1;
  transform: scale(1);
}
.locale-empty {
  padding: 20px 10px;
  text-align: center;
  color: var(--menu-muted);
}
.locale-reset {
  justify-self: center;
  min-height: 44px;
  padding-inline: 12px;
  margin-block: -5px;
  border-radius: 10px;
  color: var(--menu-accent);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.locale-reset:disabled,
.locale-item[data-disabled] {
  color: var(--menu-muted);
  cursor: default;
}
.locale-item:focus-visible,
.locale-reset:focus-visible {
  outline: 2px solid var(--menu-accent);
  outline-offset: -2px;
}
@media (hover: hover) {
  .locale-reset:enabled:hover {
    background: var(--menu-tint);
  }
  .locale-item[aria-selected='false']:hover {
    background: var(--menu-paper);
  }
}
@media (prefers-reduced-motion: no-preference) {
  .locale-item,
  .locale-reset {
    transition:
      color 180ms var(--menu-ease),
      background 210ms var(--menu-ease),
      transform 220ms var(--menu-spring);
  }
  .locale-item:active,
  .locale-reset:enabled:active {
    transform: scale(0.97);
  }
  .locale-item svg {
    transition:
      opacity 140ms var(--menu-ease),
      transform 300ms var(--menu-spring);
  }
}
</style>
