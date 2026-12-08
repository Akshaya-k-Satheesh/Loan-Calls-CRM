import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Shuffle, UserCheck, Wand2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { DataTable } from '@/components/common/DataTable'
import { SearchInput, Toolbar } from '@/components/common/Filters'
import { FormField } from '@/components/common/FormField'
import { KpiCard } from '@/components/common/KpiCard'
import { PageHeader, Panel } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { EmptyState, ErrorState, ListSkeleton } from '@/components/common/States'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { usePortal } from '@/context/PortalContext'
import { AssignDialog } from '@/features/leads/AssignDialog'
import { useApiMutation } from '@/hooks/useApiMutation'
import { cn } from '@/lib/utils'
import { assignmentsApi, leadsApi } from '@/services/endpoints'
import { ASSIGNMENT_METHOD, LEAD_STATUS } from '@/utils/constants'
import { dateTime, moneyShort, number } from '@/utils/format'

export default function DistributionPage() {
  const { to, mobile } = usePortal()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [assigning, setAssigning] = useState(false)
  const [auto, setAuto] = useState(false)
  const [histPage, setHistPage] = useState(1)

  const summary = useQuery({ queryKey: ['assignments', 'summary'], queryFn: assignmentsApi.summary })
  const unassigned = useQuery({
    queryKey: ['leads', 'unassigned', search, page],
    queryFn: () => leadsApi.list({ unassigned: true, search, page, page_size: 15, ordering: 'created_at' }),
    placeholderData: keepPreviousData,
  })
  const history = useQuery({ queryKey: ['assignments', 'history', histPage], queryFn: () => assignmentsApi.list({ page: histPage, page_size: 10 }), placeholderData: keepPreviousData })
  useEffect(() => { setPage(1) }, [search])

  const s = summary.data
  return (
    <div className="space-y-5">
      <PageHeader title="Lead Distribution" description="Morning allocation: assign manually, in bulk, or let the system balance workloads."
        actions={<>
          <Button variant="outline" disabled={!selected.size} onClick={() => setAssigning(true)}><UserCheck /> Assign selected ({selected.size})</Button>
          <Button onClick={() => setAuto(true)} disabled={!s?.unassigned_open}><Wand2 /> Auto-distribute</Button>
        </>} />

      <div className={cn('grid gap-3', mobile ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4')}>
        <KpiCard label="Unassigned leads" value={number(s?.unassigned)} icon={Shuffle} accent="amber" loading={summary.isLoading} hint={`${s?.unassigned_open ?? 0} open & distributable`} />
        <KpiCard label="Assigned leads" value={number(s?.assigned)} icon={UserCheck} accent="teal" loading={summary.isLoading} />
        <KpiCard label="Assigned today" value={number(s?.employees.reduce((a, e) => a + e.assigned_today, 0))} icon={UserCheck} loading={summary.isLoading} />
        <KpiCard label="Active employees" value={number(s?.employees.length)} icon={UserCheck} accent="violet" loading={summary.isLoading} />
      </div>

      <Panel title="Employee-wise allocation" description="Open leads are those still being worked (excludes converted, lost, invalid, not eligible, not interested)." bodyClassName="p-0">
        {summary.error ? <ErrorState error={summary.error} onRetry={summary.refetch} /> : !s ? <ListSkeleton rows={4} /> : (
          <ul className="divide-y">
            {s.employees.map((e) => {
              const max = Math.max(...s.employees.map((x) => x.open_leads), 1)
              return (
                <li key={e.employee_id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-sm sm:grid-cols-[200px_1fr_auto]">
                  <Link to={to(`/employees/${e.employee_id}`)} className="font-medium hover:underline">{e.name}<span className="block text-xs font-normal text-muted-foreground">{e.employee_code}</span></Link>
                  <div className="order-3 col-span-2 sm:order-none sm:col-span-1">
                    <Progress value={(e.open_leads / max) * 100} className="h-2" />
                  </div>
                  <div className="text-right text-xs text-muted-foreground tabular">
                    <span className="text-base font-semibold text-foreground">{e.open_leads}</span> open · {e.new_leads} new · {e.total_leads} total
                    <div>+{e.assigned_today} today · {e.calls_today}/{e.target_today} calls</div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Panel>

      <Panel title="Unassigned leads" description="Oldest first. Select leads to assign them to one employee." bodyClassName="p-0">
        <Toolbar><SearchInput value={search} onChange={setSearch} placeholder="Search unassigned…" /></Toolbar>
        <DataTable
          columns={[
            { key: 'n', header: 'Customer', cell: (l) => <Link to={to(`/leads/${l.id}`)} className="font-medium hover:underline">{l.name}<span className="block text-xs font-normal text-muted-foreground tabular">{l.phone}</span></Link> },
            { key: 'r', header: 'Requirement', cell: (l) => `${l.loan_type_display} · ${moneyShort(l.required_amount)}` },
            { key: 's', header: 'Status', cell: (l) => <StatusBadge options={LEAD_STATUS} value={l.status} /> },
            { key: 'src', header: 'Source', cell: (l) => l.source_display },
            { key: 'c', header: 'Added', cell: (l) => <span className="text-muted-foreground">{dateTime(l.created_at)}</span> },
          ]}
          rows={unassigned.data?.results}
          loading={unassigned.isLoading || unassigned.isFetching}
          error={unassigned.error}
          selectable selected={selected} onSelectedChange={setSelected}
          empty={<EmptyState icon={UserCheck} title="All leads are assigned" description="Import or add new leads to distribute them." />}
          mobileCard={(l) => (
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0"><div className="truncate font-medium">{l.name}</div><div className="text-xs text-muted-foreground">{l.phone} · {l.loan_type_display} · {moneyShort(l.required_amount)}</div></div>
              <StatusBadge options={LEAD_STATUS} value={l.status} />
            </div>
          )}
        />
        {unassigned.data && <Pagination page={unassigned.data.page} totalPages={unassigned.data.total_pages} count={unassigned.data.count} pageSize={15} onChange={setPage} />}
      </Panel>

      <Panel title="Assignment history" description="Every assignment, reassignment and unassignment — never overwritten." bodyClassName="p-0">
        {!history.data ? <ListSkeleton rows={4} /> : !history.data.results.length ? <EmptyState title="No assignments yet" /> : (
          <ul className="divide-y">
            {history.data.results.map((h) => (
              <li key={h.id} className="flex flex-col gap-1 px-4 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge options={ASSIGNMENT_METHOD} value={h.method} />
                  <Link to={to(`/leads/${h.lead}`)} className="font-medium hover:underline">{h.lead_name}</Link>
                  <span className="text-muted-foreground">{h.previous_employee_name ? `${h.previous_employee_name} → ` : '→ '}{h.employee_name ?? 'Unassigned'}</span>
                </div>
                <span className="text-xs text-muted-foreground">{dateTime(h.created_at)} · {h.assigned_by_name ?? 'System'}{h.note ? ` · ${h.note}` : ''}</span>
              </li>
            ))}
          </ul>
        )}
        {history.data && <Pagination page={history.data.page} totalPages={history.data.total_pages} count={history.data.count} pageSize={10} onChange={setHistPage} />}
      </Panel>

      <AssignDialog open={assigning} onOpenChange={setAssigning} leadIds={[...selected]} onDone={() => setSelected(new Set())} />
      <AutoDistributeDialog open={auto} onOpenChange={setAuto} available={s?.unassigned_open ?? 0} employees={s?.employees ?? []} />
    </div>
  )
}

function AutoDistributeDialog({ open, onOpenChange, available, employees }: {
  open: boolean; onOpenChange: (o: boolean) => void; available: number; employees: { employee_id: number; name: string; open_leads: number }[]
}) {
  const [strategy, setStrategy] = useState<'balanced' | 'equal'>('balanced')
  const [limit, setLimit] = useState('')
  const [perEmp, setPerEmp] = useState('')
  const [chosen, setChosen] = useState<Set<number>>(new Set())
  const [result, setResult] = useState<{ assigned: number; not_assigned: number; distribution: { employee: string; assigned: number }[] } | null>(null)
  useEffect(() => {
    if (open) { setResult(null); setLimit(''); setPerEmp(''); setChosen(new Set(employees.map((e) => e.employee_id))); setStrategy('balanced') }
  }, [open, employees])

  const run = useApiMutation(() => assignmentsApi.autoDistribute({
    strategy, employee_ids: [...chosen], ...(limit ? { limit: Number(limit) } : {}), ...(perEmp ? { per_employee: Number(perEmp) } : {}),
  }), { success: (r) => `Distributed ${r.assigned} lead(s)`, invalidate: [['leads'], ['assignments'], ['employees']], onSuccess: setResult })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Auto-distribute leads</DialogTitle>
          <DialogDescription>{available} open unassigned lead(s) available. Oldest leads are distributed first.</DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="space-y-3 text-sm">
            <p><b>{result.assigned}</b> assigned{result.not_assigned ? `, ${result.not_assigned} left unassigned (cap reached)` : ''}.</p>
            <ul className="divide-y rounded-lg border">
              {result.distribution.map((d) => <li key={d.employee} className="flex justify-between px-3 py-2"><span>{d.employee}</span><span className="font-medium tabular">+{d.assigned}</span></li>)}
            </ul>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {([['balanced', 'Balanced workload', 'Lightest-loaded employees get leads first'], ['equal', 'Equal split', 'Round-robin, same share for everyone']] as const).map(([v, t, d]) => (
                <button key={v} type="button" onClick={() => setStrategy(v)}
                  className={cn('rounded-lg border p-3 text-left text-sm', strategy === v && 'border-primary bg-accent ring-1 ring-primary')}>
                  <div className="font-medium">{t}</div><div className="text-xs text-muted-foreground">{d}</div>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="How many leads" htmlFor="lim" hint="Blank = all available"><Input id="lim" type="number" min={1} value={limit} onChange={(e) => setLimit(e.target.value)} /></FormField>
              <FormField label="Max per employee" htmlFor="pe" hint="Optional cap"><Input id="pe" type="number" min={1} value={perEmp} onChange={(e) => setPerEmp(e.target.value)} /></FormField>
            </div>
            <FormField label="Employees">
              <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border p-2">
                {employees.map((e) => (
                  <label key={e.employee_id} className="flex items-center justify-between gap-2 rounded px-2 py-1 text-sm hover:bg-muted">
                    <span className="flex items-center gap-2">
                      <input type="checkbox" className="size-4 accent-primary" checked={chosen.has(e.employee_id)}
                        onChange={() => { const n = new Set(chosen); if (n.has(e.employee_id)) n.delete(e.employee_id); else n.add(e.employee_id); setChosen(n) }} />
                      {e.name}
                    </span>
                    <span className="text-xs text-muted-foreground">{e.open_leads} open</span>
                  </label>
                ))}
              </div>
            </FormField>
          </div>
        )}
        <DialogFooter>
          {result ? <Button onClick={() => onOpenChange(false)}>Done</Button> : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button disabled={!chosen.size || run.isPending} onClick={() => run.mutate()}><Wand2 /> {run.isPending ? 'Distributing…' : 'Distribute'}</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
