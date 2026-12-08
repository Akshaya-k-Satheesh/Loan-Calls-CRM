import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/context/AuthContext'
import { banksApi, employeesApi } from '@/services/endpoints'

/** Active employees for assignment/filter dropdowns (admin only). */
export function useEmployeeOptions(includeInactive = false) {
  const { isAdmin } = useAuth()
  const q = useQuery({
    queryKey: ['employees', 'options', includeInactive],
    queryFn: () => employeesApi.list({ page_size: 500, ...(includeInactive ? {} : { is_active: true }) }),
    enabled: isAdmin,
    staleTime: 60_000,
  })
  return {
    ...q,
    employees: q.data?.results ?? [],
    options: (q.data?.results ?? []).map((e) => ({ value: String(e.id), label: `${e.full_name} (${e.employee_code})` })),
  }
}

export function useBankOptions() {
  const q = useQuery({ queryKey: ['banks', 'options'], queryFn: () => banksApi.list({ page_size: 200 }), staleTime: 60_000 })
  return { ...q, options: (q.data?.results ?? []).map((b) => ({ value: String(b.id), label: b.name })) }
}
