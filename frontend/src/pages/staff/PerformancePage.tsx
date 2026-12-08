import { useQuery } from '@tanstack/react-query'
import { format, parseISO, subDays } from 'date-fns'
import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts'
import { AXIS, ChartBox, ChartTooltip, GRID, Legend, SERIES } from '@/components/charts/ChartKit'
import { Segmented } from '@/components/common/Filters'
import { PageHeader, Panel } from '@/components/common/PageHeader'
import { ErrorState, ListSkeleton } from '@/components/common/States'
import { StatusBadge } from '@/components/common/StatusBadge'
import { usePortal } from '@/context/PortalContext'
import { cn } from '@/lib/utils'
import { employeesApi, reportsApi } from '@/services/endpoints'
import { CALL_STATUS, CALL_STATUSES } from '@/utils/constants'
import { duration, isoDate, number } from '@/utils/format'

type Range = '7' | '14' | '30'

/** Performance view shared by "My Performance" (staff) and the admin employee detail page. */
export function PerformanceView({ employeeId }: { employeeId?: number }) {
  const { mobile } = usePortal()
  const [range, setRange] = useState<Range>('14')
  const params = { date_from: isoDate(subDays(new Date(), Number(range) - 1)), date_to: isoDate() }
  const q = useQuery({
    queryKey: ['performance', employeeId ?? 'me', range],
    queryFn: () => (employeeId ? employeesApi.performance(employeeId, params) : reportsApi.myPerformance(params)),
  })
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />
  if (!q.data) return <ListSkeleton />
  const t = q.data.totals
  const avgTarget = q.data.days.length ? Math.round(q.data.days.reduce((a, d) => a + d.target, 0) / q.data.days.length) : 0

  return (
    <div className="space-y-4">
      <Segmented<Range> value={range} onChange={setRange} items={[{ value: '7', label: '7 days' }, { value: '14', label: '14 days' }, { value: '30', label: '30 days' }]} />
      <div className={cn('grid gap-3', mobile ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-4')}>
        {[
          ['Calls', number(t.calls), `of ${number(t.target)} target`],
          ['Achievement', `${t.achievement_pct}%`, 'calls vs target'],
          ['Interested', number(t.interested), `${t.conversion_pct}% conversion`],
          ['Loans', number(t.applications), `${t.approved} approved · ${t.disbursed} disbursed`],
        ].map(([l, v, h]) => (
          <div key={l} className="rounded-xl border bg-card p-3">
            <div className="text-xs text-muted-foreground">{l}</div>
            <div className="text-xl font-semibold tabular">{v}</div>
            <div className="text-xs text-muted-foreground">{h}</div>
          </div>
        ))}
      </div>
      <Panel title="Daily calls vs target" description={`Average call length ${duration(t.avg_duration_seconds)}`}>
        <Legend items={[{ label: 'Calls', color: SERIES[0] }, { label: 'Interested', color: SERIES[1] }, { label: `Target (${avgTarget})`, color: '#9ca3af' }]} />
        <ChartBox height={240}>
          <BarChart data={q.data.days.map((d) => ({ ...d, label: format(parseISO(d.date), 'd MMM') }))} barGap={2} barCategoryGap="20%">
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} minTickGap={10} />
            <YAxis tick={AXIS} tickLine={false} axisLine={false} width={32} allowDecimals={false} domain={[0, (max: number) => Math.max(max, avgTarget)]} />
            <Tooltip cursor={{ fill: 'rgba(37,125,224,0.06)' }} content={<ChartTooltip />} />
            <ReferenceLine y={avgTarget} stroke="#9ca3af" strokeDasharray="4 4" />
            <Bar dataKey="calls" name="Calls" fill={SERIES[0]} radius={[4, 4, 0, 0]} />
            <Bar dataKey="interested" name="Interested" fill={SERIES[1]} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ChartBox>
      </Panel>
      <Panel title="Outcomes" bodyClassName="p-0">
        <ul className="divide-y">
          {CALL_STATUSES.map((s) => {
            const n = q.data.by_status[s.value] ?? 0
            return (
              <li key={s.value} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                <StatusBadge options={CALL_STATUS} value={s.value} />
                <span className="flex items-center gap-3">
                  <span className="h-1.5 w-24 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${t.calls ? (n / t.calls) * 100 : 0}%` }} /></span>
                  <span className="w-8 text-right font-medium tabular">{n}</span>
                </span>
              </li>
            )
          })}
        </ul>
      </Panel>
    </div>
  )
}

export default function PerformancePage() {
  return (
    <div className="space-y-5">
      <PageHeader title="My Performance" description="Calls, conversions and loans from your own activity." />
      <PerformanceView />
    </div>
  )
}
