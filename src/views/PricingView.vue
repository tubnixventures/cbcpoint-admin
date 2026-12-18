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
import UiSkeleton from '@/components/ui/UiSkeleton.vue'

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
const SERVICES: Array<[string, string, string, string]> = [
  ['INSTITUTION_SUBSCRIPTION_MONTHLY', 'Base / mo', 'KES per school', 'Institution Base Monthly'],
  ['TEACHER_SEAT_MONTHLY', 'Seat / mo', 'KES per teacher', 'Teacher Seat Monthly'],
  ['LEARNER_SUBSCRIPTION_MONTHLY', 'Learner / mo', 'KES per learner', 'Learner Subscription Monthly'],
  ['EMAIL_SENDING', 'Send / 1k', 'KES per 1,000 sent', 'Outbound Email (per 1k)'],
  ['EMAIL_INBOUND_PROCESSING', 'Recv / msg', 'KES per received', 'Inbound Email (per msg)'],
]

const list = useResource(async () => [
  ...(await billingApi.pricing('subscription')),
  ...(await billingApi.pricing('email')),
])
const editing = ref<Record<string, unknown> | null>(null)
const creating = ref<{ level: string; code: string; serviceName: string; category: string } | null>(null)
const editLabel = ref('')
const saving = ref(false)
const form = reactive({ sellingPrice: 0, reason: '' })
const history = ref<Record<string, unknown>[]>([])
const historyLoading = ref(false)

const byKey = computed(() => {
  const map = new Map<string, Record<string, unknown>>()
  for (const row of list.data.value ?? []) map.set(`${String(row.level)}:${String(row.serviceCode)}`, row)
  return map
})

function cell(level: string, code: string) {
  return byKey.value.get(`${level}:${code}`)
}

async function loadHistory(row: Record<string, unknown>) {
  history.value = []
  historyLoading.value = true
  try {
    const items = await billingApi.pricingHistory(String(row.serviceCode))
    history.value = items.filter((h) => String(h.pricingId) === String(row.id)).slice(0, 5)
  } catch {
    history.value = []
  } finally {
    historyLoading.value = false
  }
}

function openEdit(level: string, levelLabel: string, code: string, serviceLabel: string, serviceName: string) {
  const row = cell(level, code)
  editLabel.value = `${serviceLabel} · ${levelLabel}`
  form.sellingPrice = Number(row?.sellingPrice ?? 0)
  form.reason = ''
  if (!row) {
    editing.value = null
    creating.value = {
      level,
      code,
      serviceName,
      category: code.startsWith('EMAIL_') ? 'email' : 'subscription',
    }
    history.value = []
    return
  }
  creating.value = null
  editing.value = row
  void loadHistory(row)
}

function closeModal() {
  editing.value = null
  creating.value = null
  history.value = []
}

async function save() {
  if (!(form.sellingPrice >= 0)) {
    ui.notify('error', 'Enter a valid price.')
    return
  }
  saving.value = true
  try {
    if (creating.value) {
      await billingApi.createPricing({
        level: creating.value.level,
        serviceCode: creating.value.code,
        serviceName: creating.value.serviceName,
        category: creating.value.category,
        sellingPrice: Number(form.sellingPrice),
        reason: form.reason || undefined,
      })
      ui.notify('success', 'Price created.')
    } else if (editing.value) {
      await billingApi.updatePricing(String(editing.value.id), {
        sellingPrice: Number(form.sellingPrice),
        overagePrice: Number(form.sellingPrice),
        reason: form.reason || undefined,
      })
      ui.notify('success', 'Price updated.')
    }
    closeModal()
    void list.reload()
  } catch (err) {
    ui.notify('error', (err as Error).message)
  } finally {
    saving.value = false
  }
}

const modalOpen = computed(() => Boolean(editing.value ?? creating.value))
</script>

<template>
  <div class="space-y-4">
    <div>
      <h1 class="text-xl font-bold sm:text-2xl">Tiered pricing table</h1>
      <p class="mt-1 text-sm text-slate-500">
        One price per level. Bill = base + teachers × seat + email usage. Parents pay nothing.
        Click any cell to set or change its price.
      </p>
    </div>
    <UiAlert v-if="list.error.value" tone="error">{{ list.error.value }}</UiAlert>
    <UiCard v-else>
      <UiSkeleton v-if="list.loading.value" :lines="8" />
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
              <td v-for="[code, serviceLabel, , serviceName] in SERVICES" :key="code" class="px-3 py-2">
                <button
                  class="rounded-lg px-3 py-1.5 font-semibold tabular-nums"
                  :class="cell(level, code) ? 'bg-slate-50 hover:bg-slate-900 hover:text-white' : 'border border-dashed border-slate-300 text-slate-400 hover:border-brand-500 hover:text-brand-700'"
                  @click="openEdit(level, label, code, serviceLabel, serviceName)"
                >
                  {{ cell(level, code)?.sellingPrice ?? '+ Set' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>
    <UiModal v-if="modalOpen" :title="`${creating ? 'Set' : 'Edit'} ${editLabel}`" @close="closeModal">
      <div class="grid gap-3">
        <UiInput label="Price (KES)" :model-value="form.sellingPrice" type="number" required
          @update:model-value="form.sellingPrice = Number($event)" />
        <UiInput label="Change reason" :model-value="form.reason" placeholder="Why is this changing?"
          @update:model-value="form.reason = $event" />
      </div>
      <div v-if="editing" class="mt-4">
        <p class="text-xs font-bold uppercase tracking-widest text-slate-400">Recent changes</p>
        <UiSkeleton v-if="historyLoading" :lines="2" class="mt-2" />
        <ul v-else-if="history.length" class="mt-2 space-y-1.5 text-sm">
          <li v-for="h in history" :key="String(h.id)" class="rounded-lg bg-slate-50 px-3 py-1.5">
            <span class="font-semibold">v{{ String(h.pricingVersion) }}</span>
            <span class="text-slate-500"> · {{ String((h.snapshot as Record<string, unknown> | undefined)?.sellingPrice ?? '—') }} KES</span>
            <span class="block text-xs text-slate-400">{{ String(h.reason ?? '') }} · {{ String(h.changedAt ?? '').slice(0, 10) }}</span>
          </li>
        </ul>
        <p v-else class="mt-2 text-sm text-slate-400">No recorded changes yet.</p>
      </div>
      <template #footer>
        <UiButton variant="ghost" @click="closeModal">Cancel</UiButton>
        <UiButton variant="primary" :loading="saving" @click="save">{{ creating ? 'Set price' : 'Save price' }}</UiButton>
      </template>
    </UiModal>
  </div>
</template>
