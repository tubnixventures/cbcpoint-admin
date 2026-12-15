<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'

defineProps<{ title: string }>()

const emit = defineEmits<{ (e: 'close'): void }>()

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close')
}

onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true">
    <div class="absolute inset-0 bg-slate-900/50" @click="emit('close')" />
    <div class="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
      <div class="mb-4 flex items-start justify-between gap-3">
        <h2 class="text-base font-semibold text-slate-900">{{ title }}</h2>
        <button class="btn-ghost -mr-2 -mt-2 px-2 py-1 text-lg leading-none" aria-label="Close" @click="emit('close')">×</button>
      </div>
      <slot />
      <div v-if="$slots.footer" class="mt-5 flex justify-end gap-2">
        <slot name="footer" />
      </div>
    </div>
  </div>
</template>
