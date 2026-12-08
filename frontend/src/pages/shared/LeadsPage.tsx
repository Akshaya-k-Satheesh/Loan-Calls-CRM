import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Download, MoreHorizontal, Phone, Plus, Trash2, Upload, UserCheck, UserMinus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { DataTable, type Column } from '@/components/common/DataTable'
import { FilterSelect, SearchInput, Toolbar } from '@/components/common/Filters'
import { PageHeader, Panel } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { EmptyState } from '@/components/common/States'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useAuth } from '@/context/AuthContext'
import { usePortal } from '@/context/PortalContext'
import { LogCallDialog } from '@/features/calls/LogCallDialog'
import { AssignDialog } from '@/features/leads/AssignDialog'
import { ImportDialog } from '@/features/leads/ImportDialog'
import { LeadFormDialog } from '@/features/leads/LeadFormDialog'
import { useApiMutation } from '@/hooks/useApiMutation'
import { useEmployeeOptions } from '@/hooks/useLookups'
import { useUrlState } from '@/hooks/useUrlState'
import { downloadFile, errorMessage } from '@/services/api'
import { assignmentsApi, leadsApi } from '@/services/endpoints'
import type { Lead } from '@/types'
import { CALL_STATUS, LEAD_SOURCES, LEAD_STATUS, LEAD_STATUSES, LOAN_TYPES } from '@/utils/constants'
import { moneyShort, smartDateTime } from '@/utils/format'

const DEFAULTS = { search: '', status: '', loan_type: '', source: '', assignment_status: '', assigned_to: '', not_called_today: '', ordering: '' }

export default function LeadsPage() {
  const { isAdmin } = useAuth()
  const { to } = usePortal()
  const navigate = useNavigate()
  const [f, setF] = useUrlState(DEFAULTS)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [creating, setCreating] = useState(false)
  const [importing, setImporting] = useState(false)
  const [assigning, setAssigning] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [calling, setCalling] = useState<Lead | null>(null)
  const { options: employeeOptions } = useEmployeeOptions()

  const params = { ...f, page_size: 20 }
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['leads', params],
    queryFn: () => leadsApi.list(params),
    placeholderData: keepPreviousData,
  })

  const ids = [...selected]
  const unassign = useApiMutation(() => assignmentsApi.unassign({ lead_ids: ids }), {
    success: (r) => `Unassigned ${r.unassigned} lead(s)`, invalidate: [['leads'], ['assignments']], onSuccess: () => setSelected(new Set()),
  })
  const bulkDelete = useApiMutation(() => leadsApi.bulkDelete(ids), {
    success: (r) => `Deleted ${r.deleted} lead(s)${r.skipped_with_history ? ` · ${r.skipped_with_history} kept (have call/loan history)` : ''}`,
    invalidate: [['leads'], ['assignments']], onSuccess: () => setSelected(new Set()),
  })

  const columns = useMemo<Column<Lead>[]>(() => [
    {
      key: 'name', header: 'Customer', cell: (l) => (
        <div className="min-w-40">
          <div className="font-medium text-foreground">{l.name}</div>
          <div className="text-xs text-muted-foreground tabular">{l.phone}</div>
        </div>
      ),
    },
    { key: 'loan', header: 'Requirement', cell: (l) => <div><div>{l.loan_type_display}</div><div className="text-xs text-muted-foreground">{moneyShort(l.required_amount)} · income {moneyShort(l.monthly_income)}/mo</div></div> },
    { key: 'status', header: 'Status', cell: (l) => <StatusBadge options={LEAD_STATUS} value={l.status} /> },
    ...(isAdmin ? [{ key: 'assigned', header: 'Assigned to', cell: (l: Lead) => l.assigned_to_name ?? <span className="text-amber-700">Unassigned</span> }] : []),
    {
      key: 'last', header: 'Last call', cell: (l) => l.last_called_at
        ? <div><StatusBadge options={CALL_STATUS} value={l.last_call_status} /><div className="mt-0.5 text-xs text-muted-foreground">{smartDateTime(l.last_called_at)} · {l.call_count} call{l.call_count === 1 ? '' : 's'}</div></div>
        : <span className="text-xs text-muted-foreground">Not called yet</span>,
    },
    { key: 'source', header: 'Source', cell: (l) => <span className="text-muted-foreground">{l.source_display}</span> },
    ...(!isAdmin ? [{
      key: 'act', header: '', className: 'text-right', cell: (l: Lead) => (
        <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setCalling(l) }}><Phone /> Log call</Button>
      ),
    }] : []),
  ], [isAdmin])

  return (
    <div className="space-y-5">
      <PageHeader
        title={isAdmin ? 'Leads' : 'My Leads'}
        description={isAdmin ? 'All customer leads, their status and ownership.' : 'Customers assigned to you. Tap a customer to see the full history.'}
        actions={isAdmin && (
          <>
            <Button variant="outline" onClick={() => downloadFile('/leads/export/', { ...f }, 'leads.xlsx').catch((e) => toast.error(errorMessage(e)))}>
              <Download /> Export
            </Button>
            <Button variant="outline" onClick={() => setImporting(true)}><Upload /> Import</Button>
            <Button onClick={() => setCreating(true)}><Plus /> New lead</Button>
          </>
        )}
      />

      <Panel bodyClassName="p-0">
        <Toolbar>
          <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search name, phone, email…" />
          <FilterSelect value={f.status} onChange={(v) => setF({ status: v })} options={LEAD_STATUSES} placeholder="Status" allLabel="All statuses" />
          <FilterSelect value={f.loan_type} onChange={(v) => setF({ loan_type: v })} options={LOAN_TYPES} placeholder="Loan type" allLabel="All loan types" />
          {isAdmin ? (
            <>
              <FilterSelect value={f.assignment_status} onChange={(v) => setF({ assignment_status: v })} placeholder="Assignment" allLabel="Any assignment"
                options={[{ value: 'ASSIGNED', label: 'Assigned' }, { value: 'UNASSIGNED', label: 'Unassigned' }]} />
              <FilterSelect value={f.assigned_to} onChange={(v) => setF({ assigned_to: v })} options={employeeOptions} placeholder="Employee" allLabel="All employees" />
              <FilterSelect value={f.source} onChange={(v) => setF({ source: v })} options={LEAD_SOURCES} placeholder="Source" allLabel="All sources" />
            </>
          ) : (
            <FilterSelect value={f.not_called_today} onChange={(v) => setF({ not_called_today: v })} placeholder="Call state" allLabel="All leads"
              options={[{ value: 'true', label: 'Not called today' }]} />
          )}
          <FilterSelect value={f.ordering} onChange={(v) => setF({ ordering: v })} placeholder="Sort" allLabel="Newest first"
            options={[{ value: 'last_called_at', label: 'Least recently called' }, { value: '-required_amount', label: 'Highest amount' }, { value: 'name', label: 'Name A–Z' }]} />
        </Toolbar>

        {isAdmin && selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b bg-accent/50 px-4 py-2 text-sm">
            <span className="font-medium">{selected.size} selected</span>
            <Button size="sm" onClick={() => setAssigning(true)}><UserCheck /> Assign / reassign</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="sm" variant="outline"><MoreHorizontal /> More</Button></DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onClick={() => unassign.mutate()}><UserMinus /> Unassign</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => setConfirmDelete(true)}><Trash2 /> Delete</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
          </div>
        )}

        <DataTable
          columns={columns}
          rows={data?.results}
          loading={isLoading || isFetching}
          error={error}
          onRetry={refetch}
          selectable={isAdmin}
          selected={selected}
          onSelectedChange={setSelected}
          onRowClick={(l) => navigate(to(`/leads/${l.id}`))}
          empty={<EmptyState title="No leads found" description={isAdmin ? 'Adjust filters, add a lead or import a file.' : 'No customers match. New assignments appear here every morning.'} />}
          mobileCard={(l) => (
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium">{l.name}</div>
                  <div className="text-xs text-muted-foreground tabular">{l.phone}</div>
                </div>
                <StatusBadge options={LEAD_STATUS} value={l.status} />
              </div>
              <div className="text-xs text-muted-foreground">
                {l.loan_type_display} · {moneyShort(l.required_amount)}{isAdmin && ` · ${l.assigned_to_name ?? 'Unassigned'}`}
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{l.last_called_at ? `Last call ${smartDateTime(l.last_called_at)}` : 'Not called yet'}</span>
                {!isAdmin && <Button size="xs" variant="outline" onClick={(e) => { e.stopPropagation(); setCalling(l) }}><Phone /> Log call</Button>}
              </div>
            </div>
          )}
        />
        {data && <Pagination page={data.page} totalPages={data.total_pages} count={data.count} pageSize={data.page_size} onChange={(p) => setF({ page: String(p) })} />}
      </Panel>

      <LeadFormDialog open={creating} onOpenChange={setCreating} />
      <ImportDialog open={importing} onOpenChange={setImporting} />
      <AssignDialog open={assigning} onOpenChange={setAssigning} leadIds={ids} onDone={() => setSelected(new Set())} />
      <ConfirmDialog open={confirmDelete} onOpenChange={setConfirmDelete} destructive confirmLabel="Delete"
        title={`Delete ${selected.size} lead(s)?`} description="Leads with call or loan history are kept to preserve the audit trail."
        onConfirm={() => bulkDelete.mutateAsync()} />
      {calling && <LogCallDialog open={!!calling} onOpenChange={(o) => !o && setCalling(null)} lead={calling} />}
    </div>
  )
}
