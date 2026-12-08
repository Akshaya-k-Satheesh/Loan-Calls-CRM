import { useQuery } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import {
  BadgeCheck, CalendarClock, FileClock, Hourglass, PhoneCall, Smile, UserCheck, UserPlus, UserRound, Users, Wallet,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Tooltip, XAxis, YAxis } from 'recharts'
import { AXIS, ChartBox, ChartTooltip, GRID, Legend, ORDINAL_BLUE, SERIES } from '@/components/charts/ChartKit'
import { NameAvatar } from '@/components/common/Avatar'
import { KpiCard } from '@/components/common/KpiCard'
import { PageHeader, Panel } from '@/components/common/PageHeader'
import { ErrorState, PageSkeleton } from '@/components/common/States'
import { Progress } from '@/components/ui/progress'
import { usePortal } from '@/context/PortalContext'
import { dashboardApi } from '@/services/endpoints'
import { money, moneyShort, number, relative } from '@/utils/format'

export default function DashboardPage() {
  const { to, mobile } = usePortal()
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['dashboard', 'admin'], queryFn: dashboardApi.admin, refetchInterval: 60_000 })
  if (isLoading) return <PageSkeleton />
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />
  const k = data.kpis
  const grid = mobile ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4'
  const twoCol = mobile ? 'grid gap-4' : 'grid gap-4 xl:grid-cols-2'
  const callPct = k.calls_target_today ? Math.round((k.calls_today / k.calls_target_today) * 100) : 0

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description={`Live overview · ${format(new Date(), 'EEEE, d MMMM')}`} />

      <div className={`grid gap-3 ${grid}`}>
        <KpiCard label="Total Leads" value={number(k.total_leads)} icon={UserRound} hint={`+${k.new_leads_today} today`} to={to('/leads')} />
        <KpiCard label="Assigned Leads" value={number(k.assigned_leads)} icon={UserCheck} accent="teal" to={to('/leads?assignment_status=ASSIGNED')} />
        <KpiCard label="Unassigned Leads" value={number(k.unassigned_leads)} icon={UserPlus} accent={k.unassigned_leads ? 'amber' : 'slate'} hint="Ready to distribute" to={to('/distribution')} />
        <KpiCard label="Total Employees" value={number(k.total_employees)} icon={Users} accent="violet" to={to('/employees')} />
        <KpiCard label="Calls Today" value={number(k.calls_today)} icon={PhoneCall} hint={`${callPct}% of ${number(k.calls_target_today)} target`} to={to('/calls')} />
        <KpiCard label="Interested Customers" value={number(k.interested_customers)} icon={Smile} accent="green" hint={`${k.interested_today} marked today`} to={to('/leads?status=INTERESTED')} />
        <KpiCard label="Follow-ups Pending" value={number(k.followups_pending)} icon={CalendarClock} accent={k.followups_overdue ? 'red' : 'amber'} hint={`${k.followups_today} today · ${k.followups_overdue} overdue`} to={to('/followups')} />
        <KpiCard label="Documents Pending" value={number(k.documents_pending)} icon={FileClock} accent="amber" hint="Awaiting verification" to={to('/documents?status=PENDING')} />
        <KpiCard label="Loans Processing" value={number(k.loans_processing)} icon={Hourglass} accent="violet" to={to('/applications?stage=processing')} />
        <KpiCard label="Approved Loans" value={number(k.approved_loans)} icon={BadgeCheck} accent="teal" hint={`${k.approved_awaiting_disbursal} awaiting disbursal`} to={to('/applications?status=APPROVED')} />
        <KpiCard label="Disbursed Loans" value={number(k.disbursed_loans)} icon={Wallet} accent="green" hint={`${moneyShort(k.disbursed_amount)} total`} to={to('/applications?status=DISBURSED')} />
      </div>

      <div className={twoCol}>
        <Panel title="Daily call activity" description="Last 14 days, valid calls by outcome">
          <Legend items={[{ label: 'Interested', color: SERIES[0] }, { label: 'Not interested', color: SERIES[1] }, { label: 'Unreached / other', color: SERIES[2] }]} />
          <ChartBox>
            <BarChart data={data.daily_calls.map((d) => ({ ...d, label: format(parseISO(d.date), 'd MMM'), other: d.total - d.interested - d.not_interested }))} barCategoryGap="22%">
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={12} />
              <YAxis tick={AXIS} tickLine={false} axisLine={false} width={32} allowDecimals={false} />
              <Tooltip cursor={{ fill: 'rgba(37,125,224,0.06)' }} content={<ChartTooltip />} />
              <Bar dataKey="interested" name="Interested" stackId="a" fill={SERIES[0]} stroke="#fff" strokeWidth={1} />
              <Bar dataKey="not_interested" name="Not interested" stackId="a" fill={SERIES[1]} stroke="#fff" strokeWidth={1} />
              <Bar dataKey="other" name="Unreached / other" stackId="a" fill={SERIES[2]} stroke="#fff" strokeWidth={1} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ChartBox>
        </Panel>

        <Panel title="Employee performance today" description="Valid calls against each employee’s daily target" bodyClassName="p-0">
          <ul className="divide-y">
            {data.employee_performance.map((e) => {
              const pct = e.target ? Math.min(100, Math.round((e.calls / e.target) * 100)) : 0
              return (
                <li key={e.employee_id}>
                  <Link to={to(`/employees/${e.employee_id}`)} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/40">
                    <NameAvatar name={e.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="truncate font-medium">{e.name}</span>
                        <span className="shrink-0 text-muted-foreground tabular"><span className="font-semibold text-foreground">{e.calls}</span> / {e.target}</span>
                      </div>
                      <Progress value={pct} className="mt-1.5 h-1.5" />
                      <div className="mt-1 text-xs text-muted-foreground">{e.interested} interested · {pct}% of target</div>
                    </div>
                  </Link>
                </li>
              )
            })}
            {!data.employee_performance.length && <li className="p-6 text-center text-sm text-muted-foreground">No active employees.</li>}
          </ul>
        </Panel>

        <Panel title="Lead conversion" description="All-time funnel from lead to disbursal">
          <ChartBox height={250}>
            <BarChart data={data.lead_conversion} layout="vertical" margin={{ left: 8, right: 40 }} barCategoryGap="18%">
              <XAxis type="number" hide />
              <YAxis type="category" dataKey="stage" tick={AXIS} tickLine={false} axisLine={false} width={72} />
              <Tooltip cursor={{ fill: 'rgba(37,125,224,0.06)' }} content={<ChartTooltip />} />
              <Bar dataKey="value" name="Leads" radius={[0, 4, 4, 0]}>
                {data.lead_conversion.map((_, i) => <Cell key={i} fill={ORDINAL_BLUE[Math.min(i + 1, ORDINAL_BLUE.length - 1)]} />)}
                <LabelList dataKey="value" position="right" className="fill-foreground text-xs" formatter={(v: unknown) => number(Number(v))} />
              </Bar>
            </BarChart>
          </ChartBox>
        </Panel>

        <Panel title="Loan application status" description="Current applications by stage">
          <ChartBox height={250}>
            <BarChart data={data.application_status} layout="vertical" margin={{ left: 8, right: 32 }} barCategoryGap="20%">
              <XAxis type="number" hide allowDecimals={false} />
              <YAxis type="category" dataKey="label" tick={AXIS} tickLine={false} axisLine={false} width={128} />
              <Tooltip cursor={{ fill: 'rgba(37,125,224,0.06)' }} content={<ChartTooltip />} />
              <Bar dataKey="count" name="Applications" fill={SERIES[0]} radius={[0, 4, 4, 0]}>
                <LabelList dataKey="count" position="right" className="fill-foreground text-xs" />
              </Bar>
            </BarChart>
          </ChartBox>
        </Panel>

        <Panel title="Monthly disbursement" description={`Last 12 months · ${money(k.disbursed_amount)} disbursed in total`}>
          <ChartBox>
            <BarChart data={data.monthly_disbursement.map((m) => ({ ...m, amount: Number(m.amount) }))} barCategoryGap="28%">
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="month" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(m: string) => m.split(' ')[0]!} />
              <YAxis tick={AXIS} tickLine={false} axisLine={false} width={48} tickFormatter={(v: number) => moneyShort(v)} />
              <Tooltip cursor={{ fill: 'rgba(37,125,224,0.06)' }} content={<ChartTooltip format={(v) => money(v)} />} />
              <Bar dataKey="amount" name="Disbursed" fill={SERIES[0]} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ChartBox>
        </Panel>

        <Panel title="Recent activity" bodyClassName="p-0">
          <ul className="max-h-[300px] divide-y overflow-y-auto">
            {data.recent_activity.map((a) => (
              <li key={a.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                <div className="min-w-0 flex-1">
                  <p className="text-foreground">{a.description}</p>
                  <p className="text-xs text-muted-foreground">{a.actor_name ?? 'System'} · {relative(a.created_at)}</p>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  )
}
