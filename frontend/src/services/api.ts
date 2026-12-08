import axios, { AxiosError, type AxiosRequestConfig } from 'axios'
import type { ApiError } from '@/types'

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || 'http://127.0.0.1:8000'

const ACCESS = 'crm.access'
const REFRESH = 'crm.refresh'

export const tokens = {
  get access() {
    return localStorage.getItem(ACCESS)
  },
  get refresh() {
    return localStorage.getItem(REFRESH)
  },
  set(access: string, refresh?: string) {
    localStorage.setItem(ACCESS, access)
    if (refresh) localStorage.setItem(REFRESH, refresh)
  },
  clear() {
    localStorage.removeItem(ACCESS)
    localStorage.removeItem(REFRESH)
  },
}

export const api = axios.create({ baseURL: `${API_URL}/api/v1`, timeout: 30000 })

api.interceptors.request.use((config) => {
  const t = tokens.access
  if (t) config.headers.Authorization = `Bearer ${t}`
  return config
})

/** Called when refresh fails; AuthProvider registers a handler that logs the user out. */
let onSessionExpired: () => void = () => {}
export const setSessionExpiredHandler = (fn: () => void) => {
  onSessionExpired = fn
}

// Single in-flight refresh shared by all requests that hit 401 at the same time.
let refreshing: Promise<string> | null = null

async function refreshAccess(): Promise<string> {
  const refresh = tokens.refresh
  if (!refresh) throw new Error('No refresh token')
  const { data } = await axios.post(`${API_URL}/api/v1/auth/refresh/`, { refresh })
  tokens.set(data.access, data.refresh)
  return data.access
}

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const original = error.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined
    const url = original?.url ?? ''
    const isAuthCall = url.includes('/auth/login') || url.includes('/auth/refresh')
    if (error.response?.status === 401 && original && !original._retry && !isAuthCall && tokens.refresh) {
      original._retry = true
      try {
        refreshing ??= refreshAccess().finally(() => {
          refreshing = null
        })
        const access = await refreshing
        original.headers = { ...original.headers, Authorization: `Bearer ${access}` }
        return api(original)
      } catch {
        tokens.clear()
        onSessionExpired()
      }
    }
    return Promise.reject(error)
  },
)

/** Human-readable message from any API error (uses the backend's {message, errors} envelope). */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.') {
  if (axios.isAxiosError(err)) {
    if (!err.response) return 'Cannot reach the server. Check your connection.'
    const data = err.response.data as Partial<ApiError> | Blob | undefined
    if (data && !(data instanceof Blob) && data.message) return data.message
    if (err.response.status === 403) return 'You do not have permission to do that.'
    if (err.response.status === 404) return 'Not found.'
  }
  return fallback
}

/** Field errors keyed by field name (first message only), for mapping onto forms. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!axios.isAxiosError(err)) return {}
  const errors = (err.response?.data as Partial<ApiError> | undefined)?.errors ?? {}
  return Object.fromEntries(
    Object.entries(errors).map(([k, v]) => [k, Array.isArray(v) ? String(v[0]) : String(v)]),
  )
}

/** Download a file from an authenticated endpoint. */
export async function downloadFile(url: string, params?: Record<string, unknown>, fallbackName = 'download') {
  const res = await api.get(url, { params, responseType: 'blob' })
  const cd = res.headers['content-disposition'] as string | undefined
  const match = cd?.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i)
  const name = match ? decodeURIComponent(match[1]!) : fallbackName
  const href = URL.createObjectURL(res.data as Blob)
  const a = document.createElement('a')
  a.href = href
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

/** Fetch an authenticated file as an object URL (for previews). Caller must revoke. */
export async function fetchObjectUrl(url: string) {
  const res = await api.get(url, { params: { inline: 1 }, responseType: 'blob' })
  return URL.createObjectURL(res.data as Blob)
}

/** Drop empty values so they are not sent as query params. */
export function cleanParams(params: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null && v !== 'all'))
}
