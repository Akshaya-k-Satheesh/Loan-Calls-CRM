import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Ban, Download } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { DataTable, type Column } from '@/components/common/DataTable'
import { FilterSelect, SearchInput, Toolbar } from '@/components/common/Filters'
import { FormField } from '@/components/common/FormField'
import { PageHeader, Panel } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { EmptyState } from '@/components/common/States'
import { Pill, StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/context/AuthContext'
import { usePortal } from '@/context/PortalContext'
import { useApiMutation } from '@/hooks/useApiMutation'
import { useEmployeeOptions } from '@/hooks/useLookups'
import { useUrlState } from '@/hooks/useUrlState'
import { cn } from '@/lib/utils'
import { downloadFile, errorMessage } from '@/services/api'
import { callsApi } from '@/services/endpoints'
import type { CallLog } from '@/types'
import { CALL_STATUS, CALL_STATUSES } from '@/utils/constants'
import { dateTime, duration, isoDate, number, smartDateTime } from '@/utils/format'

const today = isoDate()
const DEFAULTS = { search: '', status: '', employee: '', date_from: today, date_to: today }

export default function CallsPage() {
  const { isAdmin } = useAuth()
  const { to } = usePortal()
  const navigate = useNavigate()
  const [f, setF] = useUrlState(DEFAULTS)
  const [voiding, setVoiding] = useState<CallLog | null>(null)
  const [reason, setReason] = useState('')
  const { options: employees } = useEmployeeOptions(true)

  const params = { ...f, page_size: 25 }
  const list = useQuery({ queryKey: ['calls', params], queryFn: () => callsApi.list(params), placeholderData: keepPreviousData })
  const summary = useQuery({ queryKey: ['calls', 'summary', f], queryFn: () => callsApi.summary(f) })

  const voidCall = useApiMutation(() => callsApi.invalidate(voiding!.id, reason), {
    success: 'Call voided — it no longer counts toward performance', invalidate: [['calls'], ['employees']],
    onSuccess: () => { setVoiding(null); setReason('') },
  })

  const columns = useMemo<Column<CallLog>[]>(() => [
    { key: 'when', header: 'Date / time', cell: (c) => <span className="whitespace-nowrap tabular">{dateTime(c.called_at)}</span> },
    { key: 'cust', header: 'Customer', cell: (c) => <div><div className="font-medium">{c.lead_name}</div><div className="text-xs text-muted-foreground tabular">{c.lead_phone}</div></div> },
    ...(isAdmin ? [{ key: 'emp', header: 'Employee', cell: (c: CallLog) => c.employee_name }] : []),
    { key: 'status', header: 'Outcome', cell: (c) => <div className="flex items-center gap-1.5"><StatusBadge options={CALL_STATUS} value={c.status} />{!c.is_valid && <Pill tone="red">Voided</Pill>}</div> },
    { key: 'dur', header: 'Duration', cell: (c) => <span className="tabular">{duration(c.duration_seconds)}</span> },
    { key: 'remarks', header: 'Remarks', className: 'max-w-72', cell: (c) => <span className="line-clamp-2 text-muted-foreground">{c.remarks || '—'}</span> },
    { key: 'fu', header: 'Next follow-up', cell: (c) => <span className="whitespace-nowrap text-muted-foreground">{c.next_follow_up_at ? smartDateTime(c.next_follow_up_at) : '—'}</span> },
    ...(isAdmin ? [{
      key: 'act', header: '', cell: (c: CallLog) => c.is_valid && (
        <Button size="icon-xs" variant="ghost" title="Void call" onClick={(e) => { e.stopPropagation(); setVoiding(c) }} aria-label="Void call"><Ban /></Button>
      ),
    }] : []),
  ], [isAdmin])

  const by = summary.data?.by_status ?? {}
  return (
    <div className="space-y-5">
      <PageHeader
        title={isAdmin ? 'Call Management' : 'My Calls'}
        description={isAdmin ? 'Every call is a permanent record. Voided calls stay visible but don’t count.' : 'Your call history. Log new calls from a customer’s page.'}
        actions={isAdmin && (
          <Button variant="outline" onClick={() => downloadFile('/reports/calls/', { ...f, export: 'csv' }, 'calls.csv').catch((e) => toast.error(errorMessage(e)))}>
            <Download /> Export CSV
          </Button>
        )}
      />

      <div className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <SummaryChip label="Total" value={summary.data?.total} active={!f.status} onClick={() => setF({ status: '' })} />
        {CALL_STATUSES.map((s) => (
          <SummaryChip key={s.value} label={s.label} value={by[s.value] ?? 0} active={f.status === s.value} onClick={() => setF({ status: f.status === s.value ? '' : s.value })} />
        ))}
      </div>

      <Panel bodyClassName="p-0">
        <Toolbar>
          <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search customer or remarks…" />
          {isAdmin && <FilterSelect value={f.employee} onChange={(v) => setF({ employee: v })} options={employees} placeholder="Employee" allLabel="All employees" />}
          <div className="flex items-center gap-2">
            <Input type="date" className="h-9 w-full bg-card sm:w-38" value={f.date_from} max={f.date_to} onChange={(e) => setF({ date_from: e.target.value })} aria-label="From date" />
            <span className="text-muted-foreground">–</span>
            <Input type="date" className="h-9 w-full bg-card sm:w-38" value={f.date_to} min={f.date_from} onChange={(e) => setF({ date_to: e.target.value })} aria-label="To date" />
          </div>
          {(f.date_from !== today || f.date_to !== today) && <Button variant="ghost" size="sm" onClick={() => setF({ date_from: today, date_to: today })}>Today</Button>}
        </Toolbar>
        <DataTable
          columns={columns}
          rows={list.data?.results}
          loading={list.isLoading || list.isFetching}
          error={list.error}
          onRetry={list.refetch}
          onRowClick={(c) => navigate(to(`/leads/${c.lead}`))}
          rowClassName={(c) => (!c.is_valid ? 'opacity-55' : undefined)}
          empty={<EmptyState title="No calls in this period" description="Try a wider date range." />}
          mobileCard={(c) => (
            <div className="space-y-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><div className="truncate font-medium">{c.lead_name}</div><div className="text-xs text-muted-foreground">{smartDateTime(c.called_at)} · {duration(c.duration_seconds)}{isAdmin ? ` · ${c.employee_name}` : ''}</div></div>
                <StatusBadge options={CALL_STATUS} value={c.status} />
              </div>
              {c.remarks && <p className="line-clamp-2 text-xs text-muted-foreground">{c.remarks}</p>}
            </div>
          )}
        />
        {list.data && <Pagination page={list.data.page} totalPages={list.data.total_pages} count={list.data.count} pageSize={list.data.page_size} onChange={(p) => setF({ page: String(p) })} />}
      </Panel>

      <Dialog open={!!voiding} onOpenChange={(o) => !o && setVoiding(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Void this call?</DialogTitle>
            <DialogDescription>The record is kept for audit but excluded from targets and reports.</DialogDescription>
          </DialogHeader>
          <FormField label="Reason" htmlFor="void-reason" required>
            <Input id="void-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Test entry, duplicate" />
          </FormField>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVoiding(null)}>Cancel</Button>
            <Button variant="destructive" disabled={!reason.trim() || voidCall.isPending} onClick={() => voidCall.mutate()}>Void call</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function SummaryChip({ label, value, active, onClick }: { label: string; value?: number; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className={cn('flex shrink-0 flex-col rounded-xl border bg-card px-3.5 py-2 text-left transition hover:border-primary/40', active && 'border-primary ring-1 ring-primary')}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold tabular">{value == null ? '–' : number(value)}</span>
    </button>
  )
}
