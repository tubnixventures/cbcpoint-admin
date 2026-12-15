<script setup lang="ts">
import { RouterView } from 'vue-router'
import UiToasts from '@/components/ui/UiToasts.vue'
</script>

<template>
  <div class="min-h-screen">
    <RouterView />
    <UiToasts />
  </div>
</template>
