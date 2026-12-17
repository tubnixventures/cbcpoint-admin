import { nanoid } from 'nanoid'
import { z } from 'zod'

export class ApiError extends Error {
  status: number
  code: string
  details: unknown[]

  constructor(status: number, code: string, message: string, details: unknown[] = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

const errorEnvelopeSchema = z.object({
  success: z.literal(false),
  message: z.string().catch('Request failed'),
  error: z
    .object({ code: z.string().catch('UNKNOWN'), details: z.array(z.unknown()).catch([]) })
    .catch({ code: 'UNKNOWN', details: [] }),
})

const successEnvelopeSchema = z.object({
  success: z.literal(true),
  message: z.string().catch(''),
  data: z.unknown(),
  meta: z.record(z.string(), z.unknown()).catch({}),
})

let tokenGetter: () => string | null = () => null
let unauthorizedHandler: () => void = () => {}

export function setAuthTokenGetter(fn: () => string | null) {
  tokenGetter = fn
}

export function onUnauthorized(fn: () => void) {
  unauthorizedHandler = fn
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  query?: Record<string, string | number | undefined>
  body?: unknown
  auth?: boolean
  noAuthRedirect?: boolean
  token?: string
}

async function request<T>(base: string, path: string, opts: ApiRequestOptions): Promise<T> {
  const method = opts.method ?? 'GET'
  const url = new URL(`${base}${path}`, window.location.origin)
  for (const [k, v] of Object.entries(opts.query ?? {})) {
    if (v !== undefined) url.searchParams.set(k, String(v))
  }
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Request-Id': `adm_${nanoid(16)}`,
  }
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  if (opts.auth !== false) {
    const token = opts.token ?? tokenGetter()
    if (token) headers.Authorization = `Bearer ${token}`
  }
  let res: Response
  try {
    res = await fetch(url.toString(), {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    })
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server. Check your connection.')
  }
  if (res.status === 401 && opts.auth !== false && !opts.noAuthRedirect) {
    unauthorizedHandler()
    throw new ApiError(401, 'UNAUTHORIZED', 'Your session expired. Please sign in again.')
  }
  const json = (await res.json().catch(() => null)) as unknown
  if (!res.ok) {
    const parsed = errorEnvelopeSchema.safeParse(json)
    if (parsed.success) throw new ApiError(res.status, parsed.data.error.code, parsed.data.message, parsed.data.error.details)
    throw new ApiError(res.status, 'HTTP_ERROR', `Request failed (${res.status})`)
  }
  const parsed = successEnvelopeSchema.safeParse(json)
  if (!parsed.success) throw new ApiError(res.status, 'BAD_ENVELOPE', 'Unexpected server response shape')
  return parsed.data.data as T
}

/** Core backend (`/v1/*`) — platform-owner login. */
export function coreFetch<T = unknown>(path: string, opts: ApiRequestOptions = {}): Promise<T> {
  const base =
    ((import.meta.env.VITE_CORE_API_BASE_URL as string | undefined) ?? '').replace(/\/+$/, '') ||
    (import.meta.env.DEV ? '' : 'https://cbcpoint.tubnixventures.workers.dev')
  return request<T>(base, path, opts)
}

/** This admin worker (`/api/*`) — Firestore-backed billing console API. */
export function adminFetch<T = unknown>(path: string, opts: ApiRequestOptions = {}): Promise<T> {
  const base = ((import.meta.env.VITE_ADMIN_API_BASE_URL as string | undefined) ?? '').replace(/\/+$/, '')
  return request<T>(base, path, opts)
}
