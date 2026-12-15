<script setup lang="ts">
import { ref } from 'vue'
import { billingApi } from '@/api/modules/billing'
import { useResource, cell } from '@/composables/useResource'
import { useUiStore } from '@/stores/ui'
import UiCard from '@/components/ui/UiCard.vue'
import UiTable from '@/components/ui/UiTable.vue'
import UiBadge from '@/components/ui/UiBadge.vue'
import UiButton from '@/components/ui/UiButton.vue'
import UiModal from '@/components/ui/UiModal.vue'
import UiAlert from '@/components/ui/UiAlert.vue'

const ui = useUiStore()

const LEVELS: Array<[string, string]> = [
  ['pre_primary', 'ECDE / Pre-Primary'],
  ['primary', 'Primary'],
  ['junior_school', 'Junior Secondary'],
  ['senior_school', 'Secondary'],
  ['tvet', 'TVET'],
  ['college', 'College'],
  ['university', 'University'],
  ['special_college', 'Special College'],
  ['other', 'Other'],
]

const list = useResource(() => billingApi.institutions())
const preview = ref<{ teacherCount: number; estimated: boolean; statement: Record<string, unknown> } | null>(null)
const previewSchool = ref('')
const previewLoading = ref(false)

async function changeCategory(id: string, category: string) {
  try {
    await billingApi.updateInstitution(id, category)
    ui.notify('success', 'Billing level updated. Future bills use the new tier.')
    void list.reload()
  } catch (err) {
    ui.notify('error', (err as Error).message)
  }
}

async function openPreview(row: Record<string, unknown>) {
  previewSchool.value = String(row.name ?? row.id)
  previewLoading.value = true
  preview.value = null
  try {
    preview.value = await billingApi.billingPreview(String(row.id))
  } catch (err) {
    ui.notify('error', (err as Error).message)
  } finally {
    previewLoading.value = false
  }
}

function lines(): Record<string, unknown>[] {
  const raw = preview.value?.statement.lines
  return Array.isArray(raw) ? (raw as Record<string, unknown>[]) : []
}
</script>

<template>
  <div class="space-y-4">
    <div>
      <h1 class="text-xl font-bold sm:text-2xl">Schools & billing tiers</h1>
      <p class="mt-1 text-sm text-slate-500">Set each school's billing level, or preview its monthly bill.</p>
    </div>
    <UiAlert v-if="list.error.value" tone="error">{{ list.error.value }}</UiAlert>
    <UiCard v-else>
      <UiTable :columns="[
          { key: 'name', label: 'School' },
          { key: 'category', label: 'Billing level' },
          { key: 'verificationStatus', label: 'Status' },
        ]"
        :rows="(list.data.value ?? []) as unknown as Record<string, unknown>[]"
        :loading="list.loading.value" empty-text="No schools found.">
        <template #cell-category="{ row }">
          <select :value="String(row.category ?? 'other')" class="input"
            @change="changeCategory(String(row.id), ($event.target as HTMLSelectElement).value)">
            <option v-for="[value, label] in LEVELS" :key="value" :value="value">{{ label }}</option>
          </select>
        </template>
        <template #cell-verificationStatus="{ value }">
          <UiBadge :tone="String(value) === 'verified' ? 'green' : 'amber'">{{ value }}</UiBadge>
        </template>
        <template #actions="{ row }">
          <UiButton variant="ghost" @click="openPreview(row)">Bill</UiButton>
        </template>
      </UiTable>
    </UiCard>
    <UiModal v-if="previewSchool && (preview || previewLoading)" :title="`Monthly bill · ${previewSchool}`"
      @close="previewSchool = ''">
      <div v-if="previewLoading" class="py-6 text-center text-sm text-slate-400">Loading bill…</div>
      <div v-else-if="preview">
        <UiAlert v-if="preview.estimated" tone="info">
          Live email usage is unavailable — showing base + teacher seats only.
        </UiAlert>
        <ul class="mt-2 divide-y divide-slate-100 text-sm">
          <li v-for="l in lines()" :key="String(l.serviceCode)" class="flex items-center justify-between py-2">
            <span>{{ cell(l, 'label') }} <span class="text-slate-400">× {{ cell(l, 'quantity') }}</span></span>
            <span class="font-semibold tabular-nums">{{ cell(l, 'charge') }}</span>
          </li>
        </ul>
        <p class="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 font-bold">
          <span>Total ({{ cell(preview.statement, 'currency') }})</span>
          <span class="tabular-nums">{{ cell(preview.statement, 'total') }}</span>
        </p>
        <p class="mt-1 text-xs text-slate-400">
          {{ cell(preview.statement, 'period') }} · {{ preview.teacherCount }} billable teachers
        </p>
      </div>
      <template #footer>
        <UiButton variant="ghost" @click="previewSchool = ''">Close</UiButton>
      </template>
    </UiModal>
  </div>
</template>
