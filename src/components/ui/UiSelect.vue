<script setup lang="ts">
defineProps<{
  label?: string
  modelValue: string | number | boolean
  options: Array<{ value: string | number | boolean; label: string }>
  error?: string
  disabled?: boolean
}>()

const emit = defineEmits<{ (e: 'update:modelValue', v: string): void }>()
</script>

<template>
  <label class="block w-full min-w-0 max-w-full">
    <span v-if="label" class="mb-1 block text-sm font-medium text-slate-700">{{ label }}</span>
    <select
      :value="String(modelValue)"
      :disabled="disabled"
      class="input"
      :class="error && 'border-red-400 focus:border-red-500 focus:ring-red-100'"
      @change="emit('update:modelValue', ($event.target as HTMLSelectElement).value)"
    >
      <option v-for="o in options" :key="String(o.value)" :value="String(o.value)">{{ o.label }}</option>
    </select>
    <span v-if="error" class="mt-1 block text-xs text-red-600">{{ error }}</span>
  </label>
</template>
