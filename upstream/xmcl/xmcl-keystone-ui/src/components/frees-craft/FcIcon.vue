<template>
  <span
    v-if="url"
    class="fc-icon"
    :style="{ width: `${size}px`, height: `${size}px`, maskImage: `url(${url})`, WebkitMaskImage: `url(${url})` }"
    aria-hidden="true"
  />
</template>

<script lang="ts" setup>
import { computed } from 'vue'

const props = withDefaults(defineProps<{ name: string; size?: number }>(), { size: 18 })

const modules = import.meta.glob('../../assets/frees-craft/icons/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

const url = computed(() => {
  const suffix = `/${props.name}.svg`
  const key = Object.keys(modules).find((candidate) => candidate.endsWith(suffix))
  return key ? modules[key] : ''
})
</script>
