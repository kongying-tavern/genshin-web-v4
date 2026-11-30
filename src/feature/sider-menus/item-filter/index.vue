<script setup lang="ts">
import MapFilter from '@/components/map-filter/map-filter.vue'

const areaCode = defineModel<string | undefined>('areaCode', {
  required: false,
  default: '',
})
</script>

<template>
  <MapFilter v-model:area-code="areaCode" />
</template>
