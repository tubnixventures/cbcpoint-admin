<script setup lang="ts">
import { cell } from '@/composables/useResource'

export interface TableColumn {
  key: string
  label: string
}

withDefaults(
  defineProps<{
    columns: TableColumn[]
    rows: Record<string, unknown>[]
    loading?: boolean
    emptyText?: string
    rowKey?: string
  }>(),
  { loading: false, emptyText: 'Nothing to show yet.', rowKey: 'id' },
)
</script>

<template>
  <div class="table-wrap">
    <table class="w-full min-w-[560px] border-collapse overflow-hidden sm:min-w-0">
      <thead>
        <tr>
          <th v-for="c in columns" :key="c.key" scope="col" class="th first:rounded-tl-xl last:rounded-tr-xl">
            {{ c.label }}
          </th>
          <th v-if="$slots.actions" scope="col" class="th rounded-tr-xl"><span class="sr-only">Actions</span></th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100 bg-white">
        <tr v-if="loading">
          <td :colspan="columns.length + 1" class="td py-8 text-center text-slate-400">Loading…</td>
        </tr>
        <tr v-else-if="rows.length === 0">
          <td :colspan="columns.length + 1" class="td py-8 text-center text-slate-400">{{ emptyText }}</td>
        </tr>
        <tr v-for="row in rows" v-else :key="String(row[rowKey] ?? Math.random())" class="hover:bg-slate-50">
          <td v-for="c in columns" :key="c.key" class="td">
            <slot :name="`cell-${c.key}`" :row="row" :value="cell(row, c.key)">
              {{ cell(row, c.key) }}
            </slot>
          </td>
          <td v-if="$slots.actions" class="td text-right">
            <slot name="actions" :row="row" />
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
