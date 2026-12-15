<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { billingApi } from '@/api/modules/billing'
import { useResource } from '@/composables/useResource'
import { useUiStore } from '@/stores/ui'
import UiCard from '@/components/ui/UiCard.vue'
import UiButton from '@/components/ui/UiButton.vue'
import UiInput from '@/components/ui/UiInput.vue'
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
]
const SERVICES: Array<[string, string, string]> = [
  ['INSTITUTION_SUBSCRIPTION_MONTHLY', 'Base / mo', 'KES per school'],
  ['TEACHER_SEAT_MONTHLY', 'Seat / mo', 'KES per teacher'],
  ['LEARNER_SUBSCRIPTION_MONTHLY', 'Learner / mo', 'KES per learner'],
  ['EMAIL_SENDING', 'Send / 1k', 'KES per 1,000 sent'],
  ['EMAIL_INBOUND_PROCESSING', 'Recv / msg', 'KES per received'],
]

const list = useResource(async () => [
  ...(await billingApi.pricing('subscription')),
  ...(await billingApi.pricing('email')),
])
const editing = ref<Record<string, unknown> | null>(null)
const editLabel = ref('')
const saving = ref(false)
const form = reactive({ sellingPrice: 0, reason: '' })

const byKey = computed(() => {
  const map = new Map<string, Record<string, unknown>>()
  for (const row of list.data.value ?? []) map.set(`${String(row.level)}:${String(row.serviceCode)}`, row)
  return map
})

function cell(level: string, code: string) {
  return byKey.value.get(`${level}:${code}`)
}

function openEdit(level: string, levelLabel: string, code: string, serviceLabel: string) {
  const row = cell(level, code)
  if (!row) {
    ui.notify('error', 'No price row yet — it seeds automatically on first billing run.')
    return
  }
  editing.value = row
  editLabel.value = `${serviceLabel} · ${levelLabel}`
  form.sellingPrice = Number(row.sellingPrice ?? 0)
  form.reason = ''
}

async function save() {
  if (!editing.value || !(form.sellingPrice >= 0)) {
    ui.notify('error', 'Enter a valid price.')
    return
  }
  saving.value = true
  try {
    await billingApi.updatePricing(String(editing.value.id), {
      sellingPrice: Number(form.sellingPrice),
      overagePrice: Number(form.sellingPrice),
      reason: form.reason || undefined,
    })
    ui.notify('success', 'Price updated.')
    editing.value = null
    void list.reload()
  } catch (err) {
    ui.notify('error', (err as Error).message)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <div>
      <h1 class="text-xl font-bold sm:text-2xl">Tiered pricing table</h1>
      <p class="mt-1 text-sm text-slate-500">
        One price per level. Bill = base + teachers × seat + email usage. Parents pay nothing.
      </p>
    </div>
    <UiAlert v-if="list.error.value" tone="error">{{ list.error.value }}</UiAlert>
    <UiCard v-else>
      <div v-if="list.loading.value" class="py-8 text-center text-sm text-slate-400">Loading prices…</div>
      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-[720px] border-collapse text-sm">
          <thead>
            <tr class="border-b border-slate-200 text-left">
              <th class="px-3 py-2 font-semibold">Level</th>
              <th v-for="[, label, hint] in SERVICES" :key="label" class="px-3 py-2 font-semibold">
                {{ label }}
                <span class="block text-xs font-normal text-slate-400">{{ hint }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="[level, label] in LEVELS" :key="level" class="border-b border-slate-100 last:border-0">
              <td class="px-3 py-2 font-medium">{{ label }}</td>
              <td v-for="[code, serviceLabel] in SERVICES" :key="code" class="px-3 py-2">
                <button
                  class="rounded-lg bg-slate-50 px-3 py-1.5 font-semibold tabular-nums hover:bg-slate-900 hover:text-white"
                  @click="openEdit(level, label, code, serviceLabel)"
                >
                  {{ cell(level, code)?.sellingPrice ?? '—' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>
    <UiModal v-if="editing" :title="`Edit ${editLabel}`" @close="editing = null">
      <div class="grid gap-3">
        <UiInput label="Price (KES)" :model-value="form.sellingPrice" type="number" required
          @update:model-value="form.sellingPrice = Number($event)" />
        <UiInput label="Change reason" :model-value="form.reason" placeholder="Why is this changing?"
          @update:model-value="form.reason = $event" />
      </div>
      <template #footer>
        <UiButton variant="ghost" @click="editing = null">Cancel</UiButton>
        <UiButton variant="primary" :loading="saving" @click="save">Save price</UiButton>
      </template>
    </UiModal>
  </div>
</template>
