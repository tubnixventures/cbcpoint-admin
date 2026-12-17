import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { onUnauthorized, setAuthTokenGetter } from '@/api/client'
import { billingApi, coreApi } from '@/api/modules/billing'

const TOKEN_KEY = 'cbcadmin.accessToken'

export const useAdminAuthStore = defineStore('adminAuth', () => {
  const accessToken = ref<string | null>(localStorage.getItem(TOKEN_KEY))
  const isPlatformAdmin = ref(false)
  const bootstrapped = ref(false)
  const busy = ref(false)
  const error = ref<string | null>(null)

  const isAuthenticated = computed(() => Boolean(accessToken.value) && isPlatformAdmin.value)

  function wireClient() {
    setAuthTokenGetter(() => accessToken.value)
    onUnauthorized(() => logout())
  }

  async function login(email: string, password: string): Promise<void> {
    busy.value = true
    error.value = null
    try {
      const res = await coreApi.login({ email, password })
      const session = await billingApi.createAdminSession(res.accessToken)
      accessToken.value = session.accessToken
      localStorage.setItem(TOKEN_KEY, session.accessToken)
      const me = await billingApi.me()
      isPlatformAdmin.value = me.isPlatformAdmin
      if (!me.isPlatformAdmin) {
        await logout()
        throw new Error('This console is for platform administrators only')
      }
    } catch (err) {
      error.value = (err as Error).message
      throw err
    } finally {
      busy.value = false
    }
  }

  async function logout(): Promise<void> {
    accessToken.value = null
    isPlatformAdmin.value = false
    localStorage.removeItem(TOKEN_KEY)
  }

  async function bootstrap(): Promise<void> {
    if (bootstrapped.value) return
    wireClient()
    if (accessToken.value) {
      try {
        const me = await billingApi.me()
        isPlatformAdmin.value = me.isPlatformAdmin
        if (!me.isPlatformAdmin) await logout()
      } catch {
        await logout()
      }
    }
    bootstrapped.value = true
  }

  return { accessToken, isPlatformAdmin, bootstrapped, busy, error, isAuthenticated, login, logout, bootstrap }
})
