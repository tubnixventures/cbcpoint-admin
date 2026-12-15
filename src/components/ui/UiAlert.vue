<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{ tone?: 'error' | 'info' | 'success' }>(), { tone: 'info' })

const tones: Record<string, string> = {
  error: 'border-red-200 bg-red-50 text-red-800',
  info: 'border-brand-200 bg-brand-50 text-brand-800',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
}

const toneClass = computed(() => tones[props.tone])
</script>

<template>
  <div class="rounded-xl border px-4 py-3 text-sm" :class="toneClass" role="alert">
    <slot />
  </div>
</template>
