import { useQuery } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { AlertTriangle, CalendarClock, FileWarning, PhoneCall, PhoneForwarded, Smile, ThumbsDown, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts'
import { AXIS, ChartBox, ChartTooltip, GRID, Legend, SERIES } from '@/components/charts/ChartKit'
import { KpiCard } from '@/components/common/KpiCard'
import { PageHeader, Panel } from '@/components/common/PageHeader'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/States'
import { Pill, StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { usePortal } from '@/context/PortalContext'
import { LogCallDialog } from '@/features/calls/LogCallDialog'
import { dashboardApi } from '@/services/endpoints'
import { CALL_STATUS, LEAD_STATUS } from '@/utils/constants'
import { moneyShort, smartDateTime } from '@/utils/format'

export default function StaffDashboardPage() {
  const { user } = useAuth()
  const { to } = usePortal()
  const [calling, setCalling] = useState<{ id: number; name: string; phone: string; followupId?: number } | null>(null)
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['dashboard', 'staff'], queryFn: dashboardApi.staff, refetchInterval: 60_000 })
  if (isLoading) return <PageSkeleton />
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />
  const t = data.today
  const pct = Math.min(100, t.progress_pct)
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  return (
    <div className="space-y-6">
      <PageHeader title={`${greeting}, ${user?.full_name.split(' ')[0]}`} description={format(new Date(), 'EEEE, d MMMM')}
        actions={<Button asChild><Link to={to('/leads?not_called_today=true&ordering=last_called_at')}><PhoneForwarded /> Start calling</Link></Button>} />

      {/* target progress */}
      <section className="overflow-hidden rounded-2xl bg-sidebar p-5 text-white shadow-sm sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <TargetRing pct={pct} done={t.completed_calls} target={t.target} />
          <div className="flex-1 space-y-3">
            <div>
              <div className="text-sm text-white/60">Today’s call target</div>
              <div className="text-2xl font-semibold">{t.remaining_calls ? `${t.remaining_calls} calls to go` : 'Target achieved 🎯'}</div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-sm">
              {[['Target', t.target], ['Completed', t.completed_calls], ['Remaining', t.remaining_calls]].map(([l, v]) => (
                <div key={l} className="rounded-xl bg-white/8 px-2 py-2.5"><div className="text-xl font-semibold tabular">{v}</div><div className="text-xs text-white/60">{l}</div></div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Interested today" value={t.interested} icon={Smile} accent="green" />
        <KpiCard label="Not interested today" value={t.not_interested} icon={ThumbsDown} accent="red" />
        <KpiCard label="Follow-ups due" value={t.followups_due_today} icon={CalendarClock} accent={t.followups_overdue ? 'red' : 'amber'} hint={t.followups_overdue ? `${t.followups_overdue} overdue` : 'None overdue'} to={to('/followups')} />
        <KpiCard label="Active applications" value={t.active_applications} icon={Wallet} accent="violet" to={to('/applications?stage=active')} />
      </div>

      {(data.documents_rejected > 0 || t.followups_overdue > 0) && (
        <div className="flex flex-col gap-2 sm:flex-row">
          {t.followups_overdue > 0 && <Link to={to('/followups?bucket=overdue')} className="flex flex-1 items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 hover:bg-rose-100"><AlertTriangle className="size-4" />{t.followups_overdue} overdue follow-up(s) need attention</Link>}
          {data.documents_rejected > 0 && <Link to={to('/documents?status=REJECTED')} className="flex flex-1 items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100"><FileWarning className="size-4" />{data.documents_rejected} rejected document(s) to re-collect</Link>}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Up next" description="Assigned customers not yet called today" bodyClassName="p-0">
          {!data.next_to_call.length ? <EmptyState icon={PhoneCall} title="Everyone has been called today" /> : (
            <ul className="divide-y">
              {data.next_to_call.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <Link to={to(`/leads/${l.id}`)} className="min-w-0 text-sm">
                    <div className="truncate font-medium hover:underline">{l.name}</div>
                    <div className="text-xs text-muted-foreground">{l.phone} · {moneyShort(l.required_amount)} · {l.last_called_at ? `last ${smartDateTime(l.last_called_at)}` : 'never called'}</div>
                  </Link>
                  <div className="flex items-center gap-2">
                    <span className="hidden sm:inline"><StatusBadge options={LEAD_STATUS} value={l.status} /></span>
                    <Button size="sm" onClick={() => setCalling(l)}><PhoneCall /> Log</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Follow-ups" description="Your next scheduled activities" actions={<Button size="xs" variant="ghost" asChild><Link to={to('/followups')}>View all</Link></Button>} bodyClassName="p-0">
          {!data.upcoming_followups.length ? <EmptyState icon={CalendarClock} title="No pending follow-ups" /> : (
            <ul className="divide-y">
              {data.upcoming_followups.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                  <Link to={to(`/leads/${f.lead}`)} className="min-w-0">
                    <div className="flex items-center gap-2 font-medium">{f.lead_name}{f.is_overdue && <Pill tone="red">Overdue</Pill>}</div>
                    <div className="text-xs text-muted-foreground">{f.type_display} · {smartDateTime(f.scheduled_at)}</div>
                  </Link>
                  {f.type === 'CALL' && <Button size="sm" variant="outline" onClick={() => setCalling({ id: f.lead, name: f.lead_name, phone: f.lead_phone, followupId: f.id })}><PhoneCall /> Call</Button>}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Last 7 days" description="Your valid calls by outcome">
          <Legend items={[{ label: 'Interested', color: SERIES[0] }, { label: 'Not interested', color: SERIES[1] }, { label: 'Other', color: SERIES[2] }]} />
          <ChartBox height={220}>
            <BarChart data={data.daily_calls.map((d) => ({ ...d, label: format(parseISO(d.date), 'EEE'), other: d.total - d.interested - d.not_interested }))} barCategoryGap="25%">
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} />
              <YAxis tick={AXIS} tickLine={false} axisLine={false} width={28} allowDecimals={false} />
              <Tooltip cursor={{ fill: 'rgba(37,125,224,0.06)' }} content={<ChartTooltip />} />
              <Bar dataKey="interested" name="Interested" stackId="a" fill={SERIES[0]} stroke="#fff" strokeWidth={1} />
              <Bar dataKey="not_interested" name="Not interested" stackId="a" fill={SERIES[1]} stroke="#fff" strokeWidth={1} />
              <Bar dataKey="other" name="Other" stackId="a" fill={SERIES[2]} stroke="#fff" strokeWidth={1} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ChartBox>
        </Panel>

        <Panel title="Recent calls" actions={<Button size="xs" variant="ghost" asChild><Link to={to('/calls')}>View all</Link></Button>} bodyClassName="p-0">
          {!data.recent_calls.length ? <EmptyState title="No calls yet" /> : (
            <ul className="divide-y">
              {data.recent_calls.map((c) => (
                <li key={c.id}>
                  <Link to={to(`/leads/${c.lead}`)} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-muted/40">
                    <div className="min-w-0"><div className="truncate font-medium">{c.lead_name}</div><div className="text-xs text-muted-foreground">{smartDateTime(c.called_at)}</div></div>
                    <StatusBadge options={CALL_STATUS} value={c.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      {calling && <LogCallDialog open onOpenChange={(o) => !o && setCalling(null)} lead={calling} followupId={calling.followupId} />}
    </div>
  )
}

function TargetRing({ pct, done, target }: { pct: number; done: number; target: number }) {
  const r = 46
  const c = 2 * Math.PI * r
  return (
    <div className="relative size-32 shrink-0 self-center" role="img" aria-label={`${done} of ${target} calls completed`}>
      <svg viewBox="0 0 110 110" className="size-full -rotate-90">
        <circle cx="55" cy="55" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="10" />
        <circle cx="55" cy="55" r={r} fill="none" stroke={pct >= 100 ? '#34d399' : '#5b9cf5'} strokeWidth="10" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c - (pct / 100) * c} className="transition-[stroke-dashoffset] duration-700" />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div><div className="text-2xl font-semibold tabular">{Math.round(pct)}%</div><div className="text-[11px] text-white/60 tabular">{done}/{target}</div></div>
      </div>
    </div>
  )
}
