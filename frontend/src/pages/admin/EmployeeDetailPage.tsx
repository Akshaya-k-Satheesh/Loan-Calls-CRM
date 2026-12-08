import { useQuery } from '@tanstack/react-query'
import { Pencil, Target } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { NameAvatar } from '@/components/common/Avatar'
import { DetailRow, PageHeader, Panel } from '@/components/common/PageHeader'
import { ErrorState, PageSkeleton } from '@/components/common/States'
import { Pill } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { usePortal } from '@/context/PortalContext'
import { EmployeeFormDialog, TargetDialog } from '@/features/employees/EmployeeDialogs'
import { PerformanceView } from '@/pages/staff/PerformancePage'
import { employeesApi } from '@/services/endpoints'
import { date, relative } from '@/utils/format'

export default function EmployeeDetailPage() {
  const id = Number(useParams().id)
  const { to, mobile } = usePortal()
  const [editing, setEditing] = useState(false)
  const [targeting, setTargeting] = useState(false)
  const emp = useQuery({ queryKey: ['employee', id], queryFn: () => employeesApi.get(id) })
  if (emp.isLoading) return <PageSkeleton />
  if (emp.error || !emp.data) return <ErrorState error={emp.error} onRetry={emp.refetch} />
  const e = emp.data
  return (
    <div className="space-y-5">
      <PageHeader
        title={<span className="flex items-center gap-3"><NameAvatar name={e.full_name} className="size-10 text-sm" />{e.full_name} <Pill tone={e.is_active ? 'green' : 'neutral'}>{e.is_active ? 'Active' : 'Inactive'}</Pill></span>}
        description={`${e.employee_code} · ${e.designation}, ${e.department}`}
        actions={<>
          <Button variant="outline" onClick={() => setTargeting(true)}><Target /> Set target</Button>
          <Button variant="outline" onClick={() => setEditing(true)}><Pencil /> Edit</Button>
        </>}
      />
      <div className={mobile ? 'space-y-4' : 'grid gap-4 lg:grid-cols-[300px_1fr]'}>
        <Panel title="Profile">
          <dl className="divide-y">
            <DetailRow label="Email">{e.email}</DetailRow>
            <DetailRow label="Phone">{e.phone}</DetailRow>
            <DetailRow label="Joined">{date(e.joined_on)}</DetailRow>
            <DetailRow label="Default target">{e.daily_target} calls/day</DetailRow>
            <DetailRow label="Today's target">{e.target_today} calls</DetailRow>
            <DetailRow label="Assigned leads"><Link className="text-primary hover:underline" to={to(`/leads?assigned_to=${e.id}`)}>{e.assigned_leads}</Link></DetailRow>
            <DetailRow label="Last login">{e.last_login ? relative(e.last_login) : 'Never'}</DetailRow>
          </dl>
        </Panel>
        <PerformanceView employeeId={e.id} />
      </div>
      <EmployeeFormDialog open={editing} onOpenChange={setEditing} employee={e} />
      <TargetDialog open={targeting} onOpenChange={setTargeting} employee={e} />
    </div>
  )
}
