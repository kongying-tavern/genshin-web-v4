import { usePreferredDark } from '@vueuse/core'
import { provide, shallowRef, watchEffect, type InjectionKey, type ShallowRef } from 'vue'
import { useSettingStore } from '@/stores/setting'
import { MAX_CHROMA } from './oklch-color-picker/utils/color-conversion'

type BrandColor = ReturnType<typeof useSettingStore>['brandColor']
export const brandPreviewKey: InjectionKey<ShallowRef<BrandColor | undefined>> =
  Symbol('brandPreview')

// 每级分别定义浅色和深色模式的目标亮度与色度系数。
const palette = [
  { lightL: 0.96, darkL: 0.2, lightCR: 0.2, darkCR: 0.4 },
  { lightL: 0.9, darkL: 0.28, lightCR: 0.4, darkCR: 0.6 },
  { lightL: 0.82, darkL: 0.36, lightCR: 0.7, darkCR: 0.8 },
  { lightL: 0.74, darkL: 0.44, lightCR: 0.9, darkCR: 1.0 },
  { lightL: 0.64, darkL: 0.52, lightCR: 1.1, darkCR: 1.2 },
  { lightL: 0.54, darkL: 0.6, lightCR: 1.1, darkCR: 1.4 },
  { lightL: 0.46, darkL: 0.72, lightCR: 1.2, darkCR: 1.1 },
  { lightL: 0.35, darkL: 0.84, lightCR: 1.0, darkCR: 0.8 },
  { lightL: 0.24, darkL: 0.94, lightCR: 0.8, darkCR: 0.4 },
]

function applyBrandColor({ l, c, h }: BrandColor) {
  const style = document.body.style
  const color = (lightness: number, chroma: number) =>
    `oklch(${(lightness * 100).toFixed(1)}% ${chroma.toFixed(4)} ${h.toFixed(1)})`
  style.setProperty('--brand', color(l, c))
  palette.forEach((level, i) => {
    const light = color(level.lightL, Math.min(c * level.lightCR, MAX_CHROMA))
    const dark = color(level.darkL, Math.min(c * level.darkCR, MAX_CHROMA))
    style.setProperty(`--color-brand-${i + 1}`, `light-dark(${light}, ${dark})`)
  })
}

export function useAppearance() {
  const settings = useSettingStore()
  const preferredDark = usePreferredDark()
  const preview = shallowRef<BrandColor>()
  provide(brandPreviewKey, preview)

  watchEffect(() => {
    const dark = settings.theme === 'auto' ? preferredDark.value : settings.theme === 'dark'
    document.documentElement.classList.toggle('light', !dark)
    document.documentElement.classList.toggle('dark', dark)
  })
  watchEffect(() => applyBrandColor(preview.value ?? settings.brandColor))
}
