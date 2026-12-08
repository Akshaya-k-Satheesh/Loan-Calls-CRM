import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { toast } from 'sonner'
import { errorMessage } from '@/services/api'

interface Opts<TData, TVars> {
  success?: string | ((data: TData, vars: TVars) => string | null)
  invalidate?: QueryKey[]
  onSuccess?: (data: TData, vars: TVars) => void
  /** Return true to suppress the default error toast (e.g. when mapping errors onto a form). */
  onError?: (err: unknown) => boolean | void
}

/** useMutation + toast feedback + cache invalidation, so every write behaves the same way. */
export function useApiMutation<TData, TVars = void>(fn: (v: TVars) => Promise<TData>, opts: Opts<TData, TVars> = {}) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (data, vars) => {
      const msg = typeof opts.success === 'function' ? opts.success(data, vars) : opts.success
      if (msg) toast.success(msg)
      // dashboards depend on almost everything; always refresh them
      ;[...(opts.invalidate ?? []), ['dashboard']].forEach((key) => qc.invalidateQueries({ queryKey: key }))
      opts.onSuccess?.(data, vars)
    },
    onError: (err) => {
      if (opts.onError?.(err)) return
      toast.error(errorMessage(err))
    },
  })
}
