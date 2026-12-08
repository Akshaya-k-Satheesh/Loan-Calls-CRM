import { useQuery } from '@tanstack/react-query'
import { format, parseISO, subDays } from 'date-fns'
import { Download } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts'
import { AXIS, ChartBox, ChartTooltip, GRID, Legend, SERIES } from '@/components/charts/ChartKit'
import { FilterSelect, Segmented } from '@/components/common/Filters'
import { PageHeader, Panel } from '@/components/common/PageHeader'
import { ErrorState, ListSkeleton } from '@/components/common/States'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { usePortal } from '@/context/PortalContext'
import { useEmployeeOptions } from '@/hooks/useLookups'
import { cn } from '@/lib/utils'
import { downloadFile, errorMessage } from '@/services/api'
import { reportsApi } from '@/services/endpoints'
import { isoDate, money, moneyShort, number } from '@/utils/format'

type Period = 'daily' | 'weekly' | 'monthly'
type Tab = 'summary' | 'employees'
const RANGE: Record<Period, number> = { daily: 13, weekly: 83, monthly: 364 }

function periodLabel(p: string, period: Period) {
  const d = parseISO(p)
  return period === 'monthly' ? format(d, 'MMM yyyy') : period === 'weekly' ? `Wk of ${format(d, 'd MMM')}` : format(d, 'EEE d MMM')
}

export default function ReportsPage() {
  const { mobile } = usePortal()
  const [tab, setTab] = useState<Tab>('summary')
  const [period, setPeriod] = useState<Period>('daily')
  const [from, setFrom] = useState(isoDate(subDays(new Date(), RANGE.daily)))
  const [to, setTo] = useState(isoDate())
  const [employee, setEmployee] = useState('')
  const { options: employees } = useEmployeeOptions(true)

  const setP = (p: Period) => { setPeriod(p); setFrom(isoDate(subDays(new Date(), RANGE[p]))); setTo(isoDate()) }
  const params = { period, date_from: from, date_to: to, employee }
  const summary = useQuery({ queryKey: ['reports', 'summary', params], queryFn: () => reportsApi.summary(params), enabled: tab === 'summary' })
  const emp = useQuery({ queryKey: ['reports', 'employees', from, to], queryFn: () => reportsApi.employees({ date_from: from, date_to: to }), enabled: tab === 'employees' })

  const exportCsv = () => {
    const url = tab === 'summary' ? '/reports/summary/' : '/reports/employees/'
    downloadFile(url, { ...(tab === 'summary' ? params : { date_from: from, date_to: to }), export: 'csv' }, `${tab}.csv`).catch((e) => toast.error(errorMessage(e)))
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Reports" description="Daily, weekly, monthly and employee-wise performance."
        actions={<Button variant="outline" onClick={exportCsv}><Download /> Export CSV</Button>} />

      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 lg:flex-row lg:items-center">
        <Segmented<Tab> value={tab} onChange={setTab} items={[{ value: 'summary', label: 'Period summary' }, { value: 'employees', label: 'Employee-wise' }]} />
        <div className="hidden h-6 w-px bg-border lg:block" />
        {tab === 'summary' && <Segmented<Period> value={period} onChange={setP} items={[{ value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }]} />}
        <div className="flex items-center gap-2">
          <Input type="date" className="h-9 sm:w-38" value={from} max={to} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
          <span className="text-muted-foreground">–</span>
          <Input type="date" className="h-9 sm:w-38" value={to} min={from} onChange={(e) => setTo(e.target.value)} aria-label="To" />
        </div>
        {tab === 'summary' && <FilterSelect value={employee} onChange={setEmployee} options={employees} placeholder="Employee" allLabel="Whole team" />}
      </div>

      {tab === 'summary' ? (
        summary.error ? <ErrorState error={summary.error} onRetry={summary.refetch} /> : !summary.data ? <ListSkeleton /> : (
          <>
            <div className={cn('grid gap-3', mobile ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-6')}>
              {[
                ['Calls', number(summary.data.totals.calls)], ['Interested', number(summary.data.totals.interested)],
                ['Conversion', `${summary.data.totals.conversion_pct}%`], ['New leads', number(summary.data.totals.new_leads)],
                ['Applications', number(summary.data.totals.applications)], ['Disbursed', moneyShort(summary.data.totals.disbursed_amount)],
              ].map(([l, v]) => (
                <div key={l} className="rounded-xl border bg-card p-3"><div className="text-xs text-muted-foreground">{l}</div><div className="text-xl font-semibold tabular">{v}</div></div>
              ))}
            </div>
            <Panel title="Call outcomes per period">
              <Legend items={[{ label: 'Interested', color: SERIES[0] }, { label: 'Not interested', color: SERIES[1] }, { label: 'Unreached / other', color: SERIES[2] }]} />
              <ChartBox height={260}>
                <BarChart data={summary.data.rows.map((r) => ({ ...r, label: periodLabel(r.period, period), other: r.calls - r.interested - r.not_interested }))} barCategoryGap="22%">
                  <CartesianGrid vertical={false} stroke={GRID} />
                  <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} minTickGap={12} />
                  <YAxis tick={AXIS} tickLine={false} axisLine={false} width={32} allowDecimals={false} />
                  <Tooltip cursor={{ fill: 'rgba(37,125,224,0.06)' }} content={<ChartTooltip />} />
                  <Bar dataKey="interested" name="Interested" stackId="a" fill={SERIES[0]} stroke="#fff" strokeWidth={1} />
                  <Bar dataKey="not_interested" name="Not interested" stackId="a" fill={SERIES[1]} stroke="#fff" strokeWidth={1} />
                  <Bar dataKey="other" name="Unreached / other" stackId="a" fill={SERIES[2]} stroke="#fff" strokeWidth={1} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartBox>
            </Panel>
            <Panel title="Breakdown" bodyClassName="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow className="bg-muted/40">
                    {['Period', 'Calls', 'Interested', 'Not int.', 'Unreached', 'Conv. %', 'Talk time', 'New leads', 'Apps', 'Approved', 'Disbursed', 'Amount'].map((h) => <TableHead key={h} className="text-xs uppercase first:pl-4">{h}</TableHead>)}
                  </TableRow></TableHeader>
                  <TableBody>
                    {summary.data.rows.map((r) => (
                      <TableRow key={r.period} className="tabular">
                        <TableCell className="pl-4 font-medium">{periodLabel(r.period, period)}</TableCell>
                        <TableCell>{r.calls}</TableCell><TableCell>{r.interested}</TableCell><TableCell>{r.not_interested}</TableCell><TableCell>{r.unreached}</TableCell>
                        <TableCell>{r.conversion_pct}%</TableCell><TableCell>{Math.round(r.talk_time / 60)}m</TableCell><TableCell>{r.new_leads}</TableCell>
                        <TableCell>{r.applications}</TableCell><TableCell>{r.approved}</TableCell><TableCell>{r.disbursed}</TableCell><TableCell>{money(r.disbursed_amount)}</TableCell>
                      </TableRow>
                    ))}
                    {!summary.data.rows.length && <TableRow><TableCell colSpan={12} className="py-8 text-center text-muted-foreground">No activity in this range.</TableCell></TableRow>}
                  </TableBody>
                  <TableFooter><TableRow className="tabular font-semibold">
                    <TableCell className="pl-4">Total</TableCell>
                    {(['calls', 'interested', 'not_interested', 'unreached'] as const).map((k) => <TableCell key={k}>{summary.data.totals[k]}</TableCell>)}
                    <TableCell>{summary.data.totals.conversion_pct}%</TableCell><TableCell>{Math.round(summary.data.totals.talk_time / 60)}m</TableCell>
                    {(['new_leads', 'applications', 'approved', 'disbursed'] as const).map((k) => <TableCell key={k}>{summary.data.totals[k]}</TableCell>)}
                    <TableCell>{money(summary.data.totals.disbursed_amount)}</TableCell>
                  </TableRow></TableFooter>
                </Table>
              </div>
            </Panel>
          </>
        )
      ) : (
        emp.error ? <ErrorState error={emp.error} onRetry={emp.refetch} /> : !emp.data ? <ListSkeleton /> : (
          <>
            <Panel title="Calls vs target" description="Valid calls in the selected range">
              <Legend items={[{ label: 'Calls', color: SERIES[0] }, { label: 'Interested', color: SERIES[1] }]} />
              <ChartBox height={240}>
                <BarChart data={emp.data.rows} barCategoryGap="25%" barGap={2}>
                  <CartesianGrid vertical={false} stroke={GRID} />
                  <XAxis dataKey="name" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(n: string) => n.split(' ')[0]!} />
                  <YAxis tick={AXIS} tickLine={false} axisLine={false} width={32} allowDecimals={false} />
                  <Tooltip cursor={{ fill: 'rgba(37,125,224,0.06)' }} content={<ChartTooltip />} />
                  <Bar dataKey="calls" name="Calls" fill={SERIES[0]} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="interested" name="Interested" fill={SERIES[1]} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartBox>
            </Panel>
            <Panel title="Employee performance" bodyClassName="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow className="bg-muted/40">
                    {['Employee', 'Calls', 'Target', 'Achieved', 'Interested', 'Not int.', 'Conv. %', 'Talk', 'F/U done', 'Docs', 'Apps', 'Approved', 'Disbursed'].map((h) => <TableHead key={h} className="text-xs uppercase first:pl-4">{h}</TableHead>)}
                  </TableRow></TableHeader>
                  <TableBody>
                    {emp.data.rows.map((r) => (
                      <TableRow key={r.employee_id} className="tabular">
                        <TableCell className="pl-4"><div className="font-medium">{r.name}</div><div className="text-xs text-muted-foreground">{r.code}{!r.is_active && ' · inactive'}</div></TableCell>
                        <TableCell>{r.calls}</TableCell><TableCell>{r.target}</TableCell>
                        <TableCell><span className={cn('font-medium', r.achievement_pct >= 100 ? 'text-emerald-700' : r.achievement_pct >= 60 ? 'text-amber-700' : 'text-rose-700')}>{r.achievement_pct}%</span></TableCell>
                        <TableCell>{r.interested}</TableCell><TableCell>{r.not_interested}</TableCell><TableCell>{r.conversion_pct}%</TableCell>
                        <TableCell>{r.talk_time_min}m</TableCell><TableCell>{r.followups_completed}</TableCell><TableCell>{r.documents_uploaded}</TableCell>
                        <TableCell>{r.applications}</TableCell><TableCell>{r.approved}</TableCell><TableCell>{r.disbursed} · {moneyShort(r.disbursed_amount)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Panel>
          </>
        )
      )}
    </div>
  )
}
