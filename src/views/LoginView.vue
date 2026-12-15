<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAdminAuthStore } from '@/stores/auth'
import UiCard from '@/components/ui/UiCard.vue'
import UiInput from '@/components/ui/UiInput.vue'
import UiButton from '@/components/ui/UiButton.vue'
import UiAlert from '@/components/ui/UiAlert.vue'

const router = useRouter()
const auth = useAdminAuthStore()
const email = ref('')
const password = ref('')

async function login() {
  try {
    await auth.login(email.value.trim(), password.value)
    void router.push({ name: 'billing' })
  } catch {
    /* message already in auth.error */
  }
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center px-4">
    <div class="w-full max-w-md">
      <div class="mb-6 flex items-center gap-2">
        <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-sm font-black text-white">CB</span>
        <span class="text-base font-bold">CBCPoint Admin</span>
      </div>
      <UiCard title="Platform sign in" subtitle="Platform administrators only.">
        <UiAlert v-if="auth.error" tone="error" class="mb-4">{{ auth.error }}</UiAlert>
        <form class="space-y-3" @submit.prevent="login">
          <UiInput label="Email address" :model-value="email" type="email" autocomplete="username" required
            @update:model-value="email = $event" />
          <UiInput label="Password" :model-value="password" type="password" autocomplete="current-password" required
            @update:model-value="password = $event" />
          <UiButton type="submit" variant="primary" :loading="auth.busy" class="w-full">Sign in</UiButton>
        </form>
      </UiCard>
    </div>
  </div>
</template>
