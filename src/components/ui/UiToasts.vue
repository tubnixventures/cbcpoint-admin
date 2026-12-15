<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
const { toasts } = storeToRefs(ui)

const tones: Record<string, string> = {
  success: 'border-emerald-200 bg-emerald-600 text-white',
  error: 'border-red-200 bg-red-600 text-white',
  info: 'border-brand-200 bg-slate-900 text-white',
}
</script>

<template>
  <div class="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:items-end">
    <div
      v-for="t in toasts"
      :key="t.id"
      class="pointer-events-auto flex w-full max-w-sm items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg"
      :class="tones[t.kind]"
      role="status"
    >
      <span>{{ t.message }}</span>
      <button class="opacity-70 hover:opacity-100" aria-label="Dismiss" @click="ui.dismiss(t.id)">×</button>
    </div>
  </div>
</template>
