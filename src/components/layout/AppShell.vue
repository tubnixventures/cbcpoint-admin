<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useAdminAuthStore } from '@/stores/auth'

const auth = useAdminAuthStore()
const router = useRouter()

async function logout() {
  await auth.logout()
  void router.push({ name: 'login' })
}
</script>

<template>
  <div class="min-h-screen bg-slate-100">
    <header class="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div class="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
        <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-sm font-black text-white">CB</span>
        <span class="text-base font-bold">CBCPoint Admin</span>
        <nav class="ml-6 flex gap-1 text-sm font-medium">
          <RouterLink to="/billing" class="rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100" active-class="!bg-slate-900 !text-white">
            Email billing
          </RouterLink>
          <RouterLink to="/pricing" class="rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100" active-class="!bg-slate-900 !text-white">
            Pricing table
          </RouterLink>
          <RouterLink to="/schools" class="rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100" active-class="!bg-slate-900 !text-white">
            Schools
          </RouterLink>
        </nav>
        <button class="btn-secondary ml-auto !px-3 !py-1.5" @click="logout">Sign out</button>
      </div>
    </header>
    <main class="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <RouterView />
    </main>
  </div>
</template>
