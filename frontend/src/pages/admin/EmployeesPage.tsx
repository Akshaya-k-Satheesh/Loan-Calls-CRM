import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { KeyRound, MoreHorizontal, Pencil, Plus, Power, Target, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { NameAvatar } from '@/components/common/Avatar'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { DataTable, type Column } from '@/components/common/DataTable'
import { FilterSelect, SearchInput, Toolbar } from '@/components/common/Filters'
import { PageHeader, Panel } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { EmptyState } from '@/components/common/States'
import { Pill } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Progress } from '@/components/ui/progress'
import { usePortal } from '@/context/PortalContext'
import { EmployeeFormDialog, ResetPasswordDialog, TargetDialog } from '@/features/employees/EmployeeDialogs'
import { useApiMutation } from '@/hooks/useApiMutation'
import { useUrlState } from '@/hooks/useUrlState'
import { employeesApi } from '@/services/endpoints'
import type { Employee } from '@/types'
import { relative } from '@/utils/format'

const DEFAULTS = { search: '', is_active: '' }

export default function EmployeesPage() {
  const { to } = usePortal()
  const navigate = useNavigate()
  const [f, setF] = useUrlState(DEFAULTS)
  const [form, setForm] = useState<{ emp?: Employee } | null>(null)
  const [target, setTarget] = useState<{ emp?: Employee } | null>(null)
  const [resetPw, setResetPw] = useState<Employee | null>(null)
  const [toggling, setToggling] = useState<Employee | null>(null)
  const [deleting, setDeleting] = useState<Employee | null>(null)

  const params = { ...f, page_size: 25 }
  const list = useQuery({ queryKey: ['employees', params], queryFn: () => employeesApi.list(params), placeholderData: keepPreviousData })

  const toggle = useApiMutation((e: Employee) => (e.is_active ? employeesApi.deactivate(e.id) : employeesApi.activate(e.id)), {
    success: (e) => `${e.full_name} ${e.is_active ? 'activated' : 'deactivated'}`, invalidate: [['employees'], ['assignments']],
  })
  const remove = useApiMutation((e: Employee) => employeesApi.remove(e.id), { success: 'Employee deleted', invalidate: [['employees']] })

  const actions = (e: Employee) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild onClick={(ev) => ev.stopPropagation()}>
        <Button size="icon-sm" variant="ghost" aria-label="Actions"><MoreHorizontal /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(ev) => ev.stopPropagation()}>
        <DropdownMenuItem onClick={() => setForm({ emp: e })}><Pencil /> Edit</DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTarget({ emp: e })}><Target /> Set target</DropdownMenuItem>
        <DropdownMenuItem onClick={() => setResetPw(e)}><KeyRound /> Reset password</DropdownMenuItem>
        <DropdownMenuItem onClick={() => setToggling(e)}><Power /> {e.is_active ? 'Deactivate' : 'Activate'}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => setDeleting(e)}><Trash2 /> Delete</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  const columns = useMemo<Column<Employee>[]>(() => [
    { key: 'n', header: 'Employee', cell: (e) => <div className="flex items-center gap-2.5"><NameAvatar name={e.full_name} /><div><div className="font-medium">{e.full_name}</div><div className="text-xs text-muted-foreground">{e.employee_code} · {e.email}</div></div></div> },
    { key: 'd', header: 'Role', cell: (e) => <div><div>{e.designation}</div><div className="text-xs text-muted-foreground">{e.department}</div></div> },
    {
      key: 't', header: 'Today', cell: (e) => {
        const pct = e.target_today ? Math.min(100, (e.calls_today / e.target_today) * 100) : 0
        return <div className="w-40"><div className="flex justify-between text-xs"><span className="font-medium tabular">{e.calls_today} / {e.target_today}</span><span className="text-muted-foreground">{e.interested_today} interested</span></div><Progress value={pct} className="mt-1 h-1.5" /></div>
      },
    },
    { key: 'l', header: 'Leads', cell: (e) => <span className="tabular">{e.assigned_leads}</span> },
    { key: 's', header: 'Status', cell: (e) => <Pill tone={e.is_active ? 'green' : 'neutral'}>{e.is_active ? 'Active' : 'Inactive'}</Pill> },
    { key: 'll', header: 'Last login', cell: (e) => <span className="text-muted-foreground">{e.last_login ? relative(e.last_login) : 'Never'}</span> },
    { key: 'a', header: '', className: 'text-right', cell: actions },
  ], []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-5">
      <PageHeader title="Employees" description="Staff accounts, access and daily call targets."
        actions={<>
          <Button variant="outline" onClick={() => setTarget({})}><Target /> Team targets</Button>
          <Button onClick={() => setForm({})}><Plus /> Add employee</Button>
        </>} />
      <Panel bodyClassName="p-0">
        <Toolbar>
          <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search name, code, email…" />
          <FilterSelect value={f.is_active} onChange={(v) => setF({ is_active: v })} placeholder="Status" allLabel="All statuses"
            options={[{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }]} />
        </Toolbar>
        <DataTable columns={columns} rows={list.data?.results} loading={list.isLoading || list.isFetching} error={list.error} onRetry={list.refetch}
          onRowClick={(e) => navigate(to(`/employees/${e.id}`))}
          rowClassName={(e) => (!e.is_active ? 'opacity-60' : undefined)}
          empty={<EmptyState title="No employees" action={<Button size="sm" onClick={() => setForm({})}>Add employee</Button>} />}
          mobileCard={(e) => (
            <div className="flex items-center gap-3">
              <NameAvatar name={e.full_name} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2"><span className="truncate font-medium">{e.full_name}</span>{!e.is_active && <Pill>Inactive</Pill>}</div>
                <div className="text-xs text-muted-foreground">{e.calls_today}/{e.target_today} calls · {e.assigned_leads} leads</div>
                <Progress value={e.target_today ? Math.min(100, (e.calls_today / e.target_today) * 100) : 0} className="mt-1 h-1.5" />
              </div>
              {actions(e)}
            </div>
          )} />
        {list.data && <Pagination page={list.data.page} totalPages={list.data.total_pages} count={list.data.count} pageSize={list.data.page_size} onChange={(p) => setF({ page: String(p) })} />}
      </Panel>

      <EmployeeFormDialog open={!!form} onOpenChange={(o) => !o && setForm(null)} employee={form?.emp} />
      <TargetDialog open={!!target} onOpenChange={(o) => !o && setTarget(null)} employee={target?.emp} />
      <ResetPasswordDialog employee={resetPw} onOpenChange={(o) => !o && setResetPw(null)} />
      <ConfirmDialog open={!!toggling} onOpenChange={(o) => !o && setToggling(null)} destructive={toggling?.is_active}
        title={toggling?.is_active ? `Deactivate ${toggling?.full_name}?` : `Activate ${toggling?.full_name}?`}
        description={toggling?.is_active ? 'They will no longer be able to sign in or receive new leads. Their history is kept.' : 'They will be able to sign in again.'}
        confirmLabel={toggling?.is_active ? 'Deactivate' : 'Activate'} onConfirm={() => toggle.mutateAsync(toggling!)} />
      <ConfirmDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)} destructive title={`Delete ${deleting?.full_name}?`}
        description="Only employees without call or loan history can be deleted; their leads become unassigned. Otherwise deactivate them."
        confirmLabel="Delete" onConfirm={() => remove.mutateAsync(deleting!)} />
    </div>
  )
}
