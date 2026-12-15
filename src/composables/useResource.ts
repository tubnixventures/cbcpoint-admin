import { onMounted, ref } from 'vue'

/** Reactive loader for a single fetch: lists, details, readiness. */
export function useResource<T>(fetcher: () => Promise<T>, opts: { immediate?: boolean } = {}) {
  const data = ref<T | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function load(): Promise<void> {
    loading.value = true
    error.value = null
    try {
      data.value = await fetcher()
    } catch (err) {
      error.value = (err as Error).message
    } finally {
      loading.value = false
    }
  }

  if (opts.immediate !== false) {
    onMounted(load)
  }

  return { data, loading, error, reload: load }
}

/** Safe cell renderer for loose backend records. */
export function cell(row: Record<string, unknown>, key: string, fallback = '—'): string {
  const v = row[key]
  if (v === null || v === undefined || v === '') return fallback
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}
