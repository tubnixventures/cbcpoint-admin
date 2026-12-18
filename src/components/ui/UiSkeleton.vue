<script setup lang="ts">
withDefaults(defineProps<{ lines?: number }>(), { lines: 3 })
</script>

<template>
  <div class="animate-pulse space-y-2" aria-hidden="true">
    <div v-for="i in lines" :key="i" class="h-4 rounded bg-slate-200" :class="i === lines && 'w-2/3'" />
  </div>
</template>
