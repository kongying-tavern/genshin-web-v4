<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RegularChromeClose } from '@/ui/g-icons'

defineProps<{ src?: string; video?: string; title: string }>()
const { t } = useI18n()
const preview = useTemplateRef('preview')
const failed = ref(false)
</script>

<template>
  <div class="media" :class="{ 'has-picture': src && !failed }">
    <p v-if="failed" class="picture-error">{{ t('marker.pictureError') }}</p>
    <template v-else-if="src">
      <button
        type="button"
        class="picture"
        :aria-label="t('marker.preview')"
        aria-haspopup="dialog"
        @click="preview?.showModal()"
      >
        <img :src="src" :alt="title" referrerpolicy="no-referrer" @error="failed = true" />
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
        >
          <path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6" />
        </svg>
      </button>
      <dialog ref="preview" :aria-label="t('marker.preview')" @click.self="preview?.close()">
        <img :src="src" :alt="title" referrerpolicy="no-referrer" />
        <button type="button" :aria-label="t('close')" autofocus @click="preview?.close()">
          <RegularChromeClose class="size-5" aria-hidden="true" />
        </button>
      </dialog>
    </template>
    <a v-if="video" class="video" :href="video" target="_blank" rel="noopener noreferrer">
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8.5" stroke="currentColor" stroke-width="1.5" />
        <path d="m8 6 6 4-6 4Z" fill="currentColor" />
      </svg>
      {{ t('marker.video') }}
      <svg
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        aria-hidden="true"
      >
        <path d="M3 13 13 3M4 3h9v9" />
      </svg>
    </a>
  </div>
</template>

<style scoped>
.media {
  position: relative;
}
.video {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding-inline: 12px;
  min-height: 44px;
  border-radius: 12px;
  color: var(--menu-accent);
  background: var(--menu-tint);
  font-weight: 600;
  text-decoration: none;
}
.has-picture .video {
  position: absolute;
  bottom: 1px;
  left: 8px;
  background: #101c32d9;
  background-clip: padding-box;
  border-block: 6px solid transparent;
  border-radius: 22px;
  color: white;
  font-size: 13px;
}
.video:hover,
.video:focus-visible {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.picture {
  position: relative;
  display: grid;
  width: 100%;
  max-height: 30dvh;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border-radius: 12px;
  background: var(--menu-line);
  cursor: zoom-in;
}
.picture img {
  position: absolute;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.picture svg,
dialog button {
  position: absolute;
  color: white;
  background: #101c32c9;
  border-radius: 50%;
}
.picture svg {
  bottom: 8px;
  right: 8px;
  width: 30px;
  padding: 6px;
}
.picture-error {
  color: var(--menu-muted);
}
.picture-error + .video {
  margin-block-start: 8px;
}
dialog {
  position: fixed;
  inset: 0;
  margin: auto;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  border: 0;
  padding: 0;
  background: transparent;
  cursor: zoom-out;
}
dialog::backdrop {
  background: #08101bee;
}
dialog img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
}
dialog button {
  display: grid;
  place-items: center;
  top: calc(14px + env(safe-area-inset-top));
  right: calc(14px + env(safe-area-inset-right));
  width: 46px;
  height: 46px;
  border: 1px solid #ffffff80;
  cursor: pointer;
}
button:focus-visible {
  outline: 2px solid white;
  outline-offset: -4px;
}
</style>
