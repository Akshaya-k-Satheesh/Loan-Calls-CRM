import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { CalendarClock, Check, PhoneCall, Repeat, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FilterSelect, SearchInput, Segmented, Toolbar } from '@/components/common/Filters'
import { PageHeader, Panel } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { EmptyState, ErrorState, ListSkeleton } from '@/components/common/States'
import { Pill, StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { usePortal } from '@/context/PortalContext'
import { LogCallDialog } from '@/features/calls/LogCallDialog'
import { CloseFollowUpDialog, ScheduleFollowUpDialog } from '@/features/followups/FollowUpDialogs'
import { useEmployeeOptions } from '@/hooks/useLookups'
import { useUrlState } from '@/hooks/useUrlState'
import { cn } from '@/lib/utils'
import { followupsApi } from '@/services/endpoints'
import type { FollowUp } from '@/types'
import { FOLLOWUP_STATUS, FOLLOWUP_TYPES } from '@/utils/constants'
import { smartDateTime } from '@/utils/format'

type Bucket = 'today' | 'overdue' | 'upcoming' | 'completed'
const DEFAULTS = { bucket: 'today', search: '', type: '', employee: '' }

export default function FollowUpsPage() {
  const { isAdmin } = useAuth()
  const { to } = usePortal()
  const [f, setF] = useUrlState(DEFAULTS)
  const [closing, setClosing] = useState<{ fu: FollowUp; mode: 'complete' | 'cancel' } | null>(null)
  const [resched, setResched] = useState<FollowUp | null>(null)
  const [calling, setCalling] = useState<FollowUp | null>(null)
  const { options: employees } = useEmployeeOptions()

  const params = { ...f, page_size: 25, ordering: f.bucket === 'completed' ? '-completed_at' : 'scheduled_at' }
  const list = useQuery({ queryKey: ['followups', params], queryFn: () => followupsApi.list(params), placeholderData: keepPreviousData })
  const counts = useQuery({ queryKey: ['followups', 'counts', f.employee], queryFn: () => followupsApi.counts({ employee: f.employee }) })

  return (
    <div className="space-y-5">
      <PageHeader title="Follow-ups" description="Callbacks, document pickups and application chasers — tracked separately from calls." />
      <Panel bodyClassName="p-0">
        <div className="border-b p-3">
          <Segmented<Bucket> value={f.bucket as Bucket} onChange={(v) => setF({ bucket: v })} items={[
            { value: 'today', label: 'Today', count: counts.data?.today },
            { value: 'overdue', label: 'Overdue', count: counts.data?.overdue },
            { value: 'upcoming', label: 'Upcoming', count: counts.data?.upcoming },
            { value: 'completed', label: 'Completed', count: counts.data?.completed },
          ]} />
        </div>
        <Toolbar>
          <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search customer…" />
          <FilterSelect value={f.type} onChange={(v) => setF({ type: v })} options={FOLLOWUP_TYPES} placeholder="Type" allLabel="All types" />
          {isAdmin && <FilterSelect value={f.employee} onChange={(v) => setF({ employee: v })} options={employees} placeholder="Employee" allLabel="All employees" />}
        </Toolbar>

        {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : !list.data ? <ListSkeleton /> : !list.data.results.length ? (
          <EmptyState icon={CalendarClock} title={f.bucket === 'overdue' ? 'Nothing overdue — nice work' : 'No follow-ups here'} />
        ) : (
          <ul className={cn('divide-y', list.isFetching && 'opacity-60')}>
            {list.data.results.map((fu) => (
              <li key={fu.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <div className={cn('mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg', fu.is_overdue ? 'bg-rose-50 text-rose-600' : fu.status === 'COMPLETED' ? 'bg-emerald-50 text-emerald-600' : 'bg-blue-50 text-blue-600')}>
                    {fu.type === 'CALL' ? <PhoneCall className="size-4" /> : <CalendarClock className="size-4" />}
                  </div>
                  <div className="min-w-0 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={to(`/leads/${fu.lead}`)} className="font-medium hover:underline">{fu.lead_name}</Link>
                      <span className="text-muted-foreground">{fu.type_display}</span>
                      {fu.is_overdue && <Pill tone="red">Overdue</Pill>}
                      {fu.status !== 'PENDING' && <StatusBadge options={FOLLOWUP_STATUS} value={fu.status} />}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {smartDateTime(fu.status === 'COMPLETED' ? fu.completed_at : fu.scheduled_at)} · {fu.lead_phone}{isAdmin ? ` · ${fu.employee_name}` : ''}{fu.application_no ? ` · ${fu.application_no}` : ''}
                    </div>
                    {(fu.outcome || fu.notes) && <p className="mt-0.5 line-clamp-2 text-muted-foreground">{fu.outcome ? `→ ${fu.outcome}` : fu.notes}</p>}
                  </div>
                </div>
                {fu.status === 'PENDING' && (
                  <div className="flex shrink-0 gap-1.5 pl-12 sm:pl-0">
                    {!isAdmin && fu.type === 'CALL' && <Button size="sm" onClick={() => setCalling(fu)}><PhoneCall /> Call</Button>}
                    <Button size="sm" variant="outline" onClick={() => setClosing({ fu, mode: 'complete' })}><Check /> Done</Button>
                    <Button size="icon-sm" variant="ghost" onClick={() => setResched(fu)} aria-label="Reschedule"><Repeat /></Button>
                    <Button size="icon-sm" variant="ghost" onClick={() => setClosing({ fu, mode: 'cancel' })} aria-label="Cancel"><X /></Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {list.data && <Pagination page={list.data.page} totalPages={list.data.total_pages} count={list.data.count} pageSize={list.data.page_size} onChange={(p) => setF({ page: String(p) })} />}
      </Panel>

      <CloseFollowUpDialog followUp={closing?.fu ?? null} mode={closing?.mode ?? 'complete'} onOpenChange={(o) => !o && setClosing(null)} />
      {resched && <ScheduleFollowUpDialog open onOpenChange={(o) => !o && setResched(null)} leadId={resched.lead} leadName={resched.lead_name} existing={resched} />}
      {calling && <LogCallDialog open onOpenChange={(o) => !o && setCalling(null)} lead={{ id: calling.lead, name: calling.lead_name, phone: calling.lead_phone }} followupId={calling.id} />}
    </div>
  )
}
