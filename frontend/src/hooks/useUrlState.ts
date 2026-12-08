import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'

/**
 * List-page state (page, search, filters) kept in the URL so views are shareable and survive refresh.
 * Changing any filter resets to page 1.
 */
export function useUrlState<T extends Record<string, string>>(defaults: T) {
  const [params, setParams] = useSearchParams()

  const state = useMemo(() => {
    const out: Record<string, string> = { page: '1', ...defaults }
    params.forEach((v, k) => {
      out[k] = v
    })
    return out as T & { page: string }
  }, [params, defaults])

  const set = useCallback(
    (patch: Partial<T & { page: string }>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          const resetsPage = Object.keys(patch).some((k) => k !== 'page')
          Object.entries(patch).forEach(([k, v]) => {
            const dflt = k === 'page' ? '1' : (defaults as Record<string, string>)[k]
            // drop values equal to the default; keep an explicit '' when the default is non-empty ("All")
            if (v == null || v === dflt) next.delete(k)
            else next.set(k, String(v))
          })
          if (resetsPage && !('page' in patch)) next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setParams, defaults],
  )

  return [state, set] as const
}
