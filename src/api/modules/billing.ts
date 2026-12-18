import { adminFetch, coreFetch } from '../client'

export const coreApi = {
  login: (body: Record<string, unknown>) =>
    coreFetch<{ accessToken: string; refreshToken: string }>('/v1/auth/login', {
      method: 'POST',
      body,
      auth: false,
      noAuthRedirect: true,
    }),
}

export const billingApi = {
  createAdminSession: (coreAccessToken: string) =>
    adminFetch<{ accessToken: string; expiresIn: number; isPlatformAdmin: boolean }>('/api/auth/session', {
      method: 'POST',
      token: coreAccessToken,
      noAuthRedirect: true,
    }),
  me: () => adminFetch<{ userId: string; isPlatformAdmin: boolean }>('/api/me'),
  pricing: (category?: string, level?: string) =>
    adminFetch<Record<string, unknown>[]>('/api/pricing', { query: { category, level } }),
  updatePricing: (id: string, body: Record<string, unknown>) =>
    adminFetch<Record<string, unknown>>(`/api/pricing/${id}`, { method: 'PATCH', body }),
  createPricing: (body: Record<string, unknown>) =>
    adminFetch<Record<string, unknown>>('/api/pricing', { method: 'POST', body }),
  pricingHistory: (serviceCode?: string) =>
    adminFetch<Record<string, unknown>[]>('/api/pricing/history', { query: { serviceCode } }),
  emailUsage: (period: string, institutionId?: string) =>
    adminFetch<{ rows: Record<string, unknown>[]; totals: Record<string, unknown>; period: string }>(
      '/api/email-usage',
      { query: { period, institutionId } },
    ),
  institutions: () =>
    adminFetch<Array<{ id: string; name: string; category: string; verificationStatus: string }>>(
      '/api/institutions',
    ),
  updateInstitution: (id: string, category: string) =>
    adminFetch<Record<string, unknown>>(`/api/institutions/${id}`, { method: 'PATCH', body: { category } }),
  billingPreview: (institutionId: string, period?: string) =>
    adminFetch<{ teacherCount: number; estimated: boolean; statement: Record<string, unknown> }>(
      '/api/billing-preview',
      { query: { institutionId, period } },
    ),
  trashSweep: (olderThanDays = 30) =>
    adminFetch<Record<string, unknown>>('/api/email/trash-sweep', {
      method: 'POST',
      query: { olderThanDays },
    }),
}
