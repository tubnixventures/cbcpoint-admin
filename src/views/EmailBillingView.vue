<script setup lang="ts">
import { computed, ref } from 'vue'
import { billingApi } from '@/api/modules/billing'
import { useResource, cell } from '@/composables/useResource'
import { useUiStore } from '@/stores/ui'
import UiCard from '@/components/ui/UiCard.vue'
import UiTable from '@/components/ui/UiTable.vue'
import UiButton from '@/components/ui/UiButton.vue'
import UiInput from '@/components/ui/UiInput.vue'
import UiModal from '@/components/ui/UiModal.vue'
import UiAlert from '@/components/ui/UiAlert.vue'

const ui = useUiStore()
const period = ref(new Date().toISOString().slice(0, 7))
const usage = useResource(() => billingApi.emailUsage(period.value))
const schools = useResource(() => billingApi.institutions())
const sweeping = ref(false)
const showSweep = ref(false)

const names = computed(() => {
  const map = new Map<string, string>()
  for (const s of schools.data.value ?? []) map.set(s.id, s.name)
  return map
})

function reload() {
  void usage.reload()
}

async function sweep() {
  sweeping.value = true
  try {
    const res = await billingApi.trashSweep(30)
    ui.notify('success', `Trash sweep purged ${String(res.purged ?? 0)} messages older than 30 days`)
    showSweep.value = false
  } catch (err) {
    ui.notify('error', (err as Error).message)
  } finally {
    sweeping.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 class="text-xl font-bold sm:text-2xl">Email billing</h1>
        <p class="mt-1 text-sm text-slate-500">Custom-domain sent and received emails, charged from the pricing table.</p>
      </div>
      <UiButton variant="secondary" @click="showSweep = true">Run trash sweep</UiButton>
    </div>
    <UiCard>
      <div class="mb-3 flex max-w-xs flex-col gap-2 sm:flex-row sm:items-end">
        <UiInput label="Month" :model-value="period" type="month" @update:model-value="period = $event" />
        <UiButton variant="secondary" @click="reload">Load</UiButton>
      </div>
      <UiAlert v-if="usage.error.value" tone="error">{{ usage.error.value }}</UiAlert>
      <div v-else>
        <div class="mb-3 grid grid-cols-3 gap-2">
          <div class="rounded-xl bg-slate-50 p-3 text-center">
            <p class="text-xs text-slate-400">Sent</p>
            <p class="text-lg font-bold">{{ cell((usage.data.value?.totals ?? {}) as Record<string, unknown>, 'sent', '0') }}</p>
          </div>
          <div class="rounded-xl bg-slate-50 p-3 text-center">
            <p class="text-xs text-slate-400">Received</p>
            <p class="text-lg font-bold">{{ cell((usage.data.value?.totals ?? {}) as Record<string, unknown>, 'received', '0') }}</p>
          </div>
          <div class="rounded-xl bg-slate-50 p-3 text-center">
            <p class="text-xs text-slate-400">Charge</p>
            <p class="text-lg font-bold">{{ cell((usage.data.value?.totals ?? {}) as Record<string, unknown>, 'charge', '0') }}</p>
          </div>
        </div>
        <UiTable :columns="[
            { key: 'institutionId', label: 'School' },
            { key: 'serviceCode', label: 'Service' },
            { key: 'chargeableQuantity', label: 'Qty' },
            { key: 'unitPrice', label: 'Unit' },
            { key: 'charge', label: 'Charge' },
          ]"
          :rows="usage.data.value?.rows ?? []" :loading="usage.loading.value" empty-text="No email usage this month.">
          <template #cell-institutionId="{ row }">{{ names.get(String(row.institutionId)) ?? row.institutionId }}</template>
        </UiTable>
      </div>
    </UiCard>
    <UiModal v-if="showSweep" title="Run trash sweep?" @close="showSweep = false">
      <p class="text-sm text-slate-600">Permanently deletes trashed emails older than 30 days across all schools. This cannot be undone.</p>
      <template #footer>
        <UiButton variant="ghost" @click="showSweep = false">Cancel</UiButton>
        <UiButton variant="danger" :loading="sweeping" @click="sweep">Run sweep</UiButton>
      </template>
    </UiModal>
  </div>
</template>
