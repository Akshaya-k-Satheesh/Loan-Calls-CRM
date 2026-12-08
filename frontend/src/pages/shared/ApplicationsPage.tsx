import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DataTable, type Column } from '@/components/common/DataTable'
import { FilterSelect, SearchInput, Toolbar } from '@/components/common/Filters'
import { PageHeader, Panel } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { EmptyState } from '@/components/common/States'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { usePortal } from '@/context/PortalContext'
import { NewApplicationDialog } from '@/features/loans/LoanDialogs'
import { useBankOptions, useEmployeeOptions } from '@/hooks/useLookups'
import { useUrlState } from '@/hooks/useUrlState'
import { cn } from '@/lib/utils'
import { applicationsApi } from '@/services/endpoints'
import type { LoanApplication } from '@/types'
import { APP_PIPELINE, APP_STATUS, APP_STATUSES } from '@/utils/constants'
import { date, moneyShort, smartDateTime } from '@/utils/format'

const DEFAULTS = { search: '', status: '', stage: '', bank: '', employee: '' }

export default function ApplicationsPage() {
  const { isAdmin } = useAuth()
  const { to } = usePortal()
  const navigate = useNavigate()
  const [f, setF] = useUrlState(DEFAULTS)
  const [creating, setCreating] = useState(false)
  const { options: banks } = useBankOptions()
  const { options: employees } = useEmployeeOptions()
  const params = { ...f, page_size: 20, ordering: '-updated_at' }
  const list = useQuery({ queryKey: ['applications', params], queryFn: () => applicationsApi.list(params), placeholderData: keepPreviousData })
  const counts = useQuery({ queryKey: ['applications', 'counts'], queryFn: () => applicationsApi.counts() })

  const columns = useMemo<Column<LoanApplication>[]>(() => [
    { key: 'no', header: 'Application', cell: (a) => <div><div className="font-medium tabular">{a.application_no}</div><div className="text-xs text-muted-foreground">{date(a.created_at)}</div></div> },
    { key: 'cust', header: 'Customer', cell: (a) => <div><div className="font-medium">{a.lead_name}</div><div className="text-xs text-muted-foreground tabular">{a.lead_phone}</div></div> },
    { key: 'bank', header: 'Bank / scheme', cell: (a) => <div><div>{a.bank_name}</div><div className="text-xs text-muted-foreground">{a.scheme_name}</div></div> },
    { key: 'amt', header: 'Amount', cell: (a) => <div className="tabular"><div>{moneyShort(a.approved_amount ?? a.requested_amount)}</div><div className="text-xs text-muted-foreground">{a.tenure_months} months</div></div> },
    ...(isAdmin ? [{ key: 'emp', header: 'Handled by', cell: (a: LoanApplication) => a.employee_name ?? '—' }] : []),
    { key: 'status', header: 'Status', cell: (a) => <div><StatusBadge options={APP_STATUS} value={a.status} /><div className="mt-0.5 text-xs text-muted-foreground">updated {smartDateTime(a.updated_at)}</div></div> },
  ], [isAdmin])

  const c = counts.data ?? {}
  return (
    <div className="space-y-5">
      <PageHeader title="Loan Applications" description="Track every application from draft to disbursal."
        actions={!isAdmin && <Button onClick={() => setCreating(true)}><Plus /> New application</Button>} />

      <div className="scroll-thin -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {APP_STATUSES.map((s) => (
          <button key={s.value} type="button" onClick={() => setF({ status: f.status === s.value ? '' : s.value, stage: '' })}
            className={cn('shrink-0 rounded-xl border bg-card px-3 py-2 text-left transition hover:border-primary/40', f.status === s.value && 'border-primary ring-1 ring-primary')}>
            <div className="text-[11px] whitespace-nowrap text-muted-foreground">{s.label}</div>
            <div className="text-lg font-semibold tabular">{c[s.value] ?? 0}</div>
          </button>
        ))}
      </div>

      <Panel bodyClassName="p-0">
        <Toolbar>
          <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Application no., customer, bank ref…" />
          <FilterSelect value={f.stage} onChange={(v) => setF({ stage: v, status: '' })} placeholder="Stage" allLabel="All stages"
            options={[{ value: 'active', label: 'Active' }, { value: 'processing', label: 'Processing' }, { value: 'closed', label: 'Closed / final' }]} />
          <FilterSelect value={f.bank} onChange={(v) => setF({ bank: v })} options={banks} placeholder="Bank" allLabel="All banks" />
          {isAdmin && <FilterSelect value={f.employee} onChange={(v) => setF({ employee: v })} options={employees} placeholder="Employee" allLabel="All employees" />}
        </Toolbar>
        <DataTable
          columns={columns}
          rows={list.data?.results}
          loading={list.isLoading || list.isFetching}
          error={list.error}
          onRetry={list.refetch}
          onRowClick={(a) => navigate(to(`/applications/${a.id}`))}
          empty={<EmptyState title="No applications" description={!isAdmin ? 'Create one from an interested customer’s page.' : undefined} />}
          mobileCard={(a) => (
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><div className="truncate font-medium">{a.lead_name}</div><div className="text-xs text-muted-foreground">{a.application_no} · {a.bank_name}</div></div>
                <StatusBadge options={APP_STATUS} value={a.status} />
              </div>
              <MiniPipeline status={a.status} />
              <div className="text-xs text-muted-foreground">{moneyShort(a.approved_amount ?? a.requested_amount)} · {a.scheme_name}</div>
            </div>
          )}
        />
        {list.data && <Pagination page={list.data.page} totalPages={list.data.total_pages} count={list.data.count} pageSize={list.data.page_size} onChange={(p) => setF({ page: String(p) })} />}
      </Panel>
      <NewApplicationDialog open={creating} onOpenChange={setCreating} onCreated={(a) => navigate(to(`/applications/${a.id}`))} />
    </div>
  )
}

export function MiniPipeline({ status }: { status: string }) {
  const idx = APP_PIPELINE.indexOf(status)
  const rejected = status === 'REJECTED'
  return (
    <div className="flex gap-0.5" aria-hidden>
      {APP_PIPELINE.map((s, i) => (
        <span key={s} className={cn('h-1 flex-1 rounded-full', rejected ? (i <= 4 ? 'bg-rose-300' : 'bg-muted') : i <= idx ? 'bg-primary' : 'bg-muted')} />
      ))}
    </div>
  )
}
