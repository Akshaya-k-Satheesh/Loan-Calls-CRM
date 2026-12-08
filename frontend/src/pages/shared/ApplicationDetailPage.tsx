import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CalendarPlus, Check, Eye, Upload, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { DetailRow, PageHeader, Panel } from '@/components/common/PageHeader'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/States'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { usePortal } from '@/context/PortalContext'
import { DocumentPreviewDialog, UploadDocumentDialog } from '@/features/documents/DocumentDialogs'
import { ScheduleFollowUpDialog } from '@/features/followups/FollowUpDialogs'
import { TransitionDialog } from '@/features/loans/LoanDialogs'
import { cn } from '@/lib/utils'
import { applicationsApi, documentsApi } from '@/services/endpoints'
import type { CustomerDocument } from '@/types'
import { APP_PIPELINE, APP_STATUS, DOC_STATUS, DOC_TYPE, labelOf } from '@/utils/constants'
import { dateTime, money } from '@/utils/format'

const ADMIN_ONLY = new Set(['APPROVED', 'REJECTED', 'DISBURSED', 'CLOSED'])

export default function ApplicationDetailPage() {
  const id = Number(useParams().id)
  const { isAdmin } = useAuth()
  const { to, mobile } = usePortal()
  const [target, setTarget] = useState<string | null>(null)
  const [uploading, setUploading] = useState<string | null>(null)
  const [preview, setPreview] = useState<CustomerDocument | null>(null)
  const [scheduling, setScheduling] = useState(false)

  const app = useQuery({ queryKey: ['application', id], queryFn: () => applicationsApi.get(id) })
  const history = useQuery({ queryKey: ['application', id, 'history'], queryFn: () => applicationsApi.history(id), enabled: app.isSuccess })
  const docs = useQuery({
    queryKey: ['documents', 'lead', app.data?.lead],
    queryFn: () => documentsApi.list({ lead: app.data!.lead, page_size: 100 }),
    enabled: !!app.data,
  })

  if (app.isLoading) return <PageSkeleton />
  if (app.error || !app.data) return <ErrorState error={app.error} onRetry={app.refetch} />
  const a = app.data
  const idx = APP_PIPELINE.indexOf(a.status)
  const latestDoc = (type: string) => docs.data?.results.find((d) => d.doc_type === type)
  const staffBlocked = !isAdmin && a.allowed_transitions.length === 0 && !['DISBURSED', 'CLOSED', 'REJECTED'].includes(a.status)

  return (
    <div className="space-y-5">
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2">{a.application_no} <StatusBadge options={APP_STATUS} value={a.status} /></span>}
        description={<><Link to={to(`/leads/${a.lead}`)} className="text-primary hover:underline">{a.lead_name}</Link> · {a.bank_name} · {a.scheme_name}</>}
        actions={<Button variant="outline" onClick={() => setScheduling(true)}><CalendarPlus /> Follow-up</Button>}
      />

      {/* pipeline */}
      <Panel bodyClassName="p-4">
        <ol className={cn('flex gap-2', mobile ? 'flex-col' : 'flex-col md:flex-row md:gap-0')}>
          {APP_PIPELINE.map((s, i) => {
            const done = a.status !== 'REJECTED' && i < idx
            const current = s === a.status
            const rejectedHere = a.status === 'REJECTED' && s === 'APPROVED'
            return (
              <li key={s} className={cn('flex flex-1 items-center gap-2', !mobile && 'md:flex-col md:text-center')}>
                <span className={cn('grid size-7 shrink-0 place-items-center rounded-full border-2 text-xs font-semibold',
                  rejectedHere ? 'border-rose-500 bg-rose-500 text-white' : done ? 'border-primary bg-primary text-white' : current ? 'border-primary bg-accent text-primary' : 'border-muted bg-card text-muted-foreground')}>
                  {rejectedHere ? <XCircle className="size-4" /> : done ? <Check className="size-4" /> : i + 1}
                </span>
                <span className={cn('text-xs', current || rejectedHere ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                  {rejectedHere ? 'Rejected' : labelOf(APP_STATUS, s)}
                </span>
              </li>
            )
          })}
        </ol>
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4">
          {a.allowed_transitions.length ? (
            <>
              <span className="mr-1 text-sm text-muted-foreground">Next step:</span>
              {a.allowed_transitions.map((t) => (
                <Button key={t.value} size="sm" variant={t.value === 'REJECTED' || t.value === 'CLOSED' ? 'outline' : 'default'}
                  className={cn(t.value === 'REJECTED' && 'text-rose-600')} onClick={() => setTarget(t.value)}>
                  {t.label}
                </Button>
              ))}
            </>
          ) : <span className="text-sm text-muted-foreground">{['DISBURSED', 'CLOSED', 'REJECTED'].includes(a.status) ? 'This application has reached a final stage.' : 'No further actions available.'}</span>}
          {!isAdmin && ['UNDER_REVIEW', 'SUBMITTED', 'APPROVED'].includes(a.status) && (
            <span className="text-xs text-muted-foreground">Approval, rejection and disbursement are done by an administrator.</span>
          )}
          {staffBlocked && <span className="text-xs text-muted-foreground">Waiting on an administrator.</span>}
        </div>
        {a.missing_documents && a.missing_documents.length > 0 && ['DRAFT', 'DOCUMENTS_PENDING'].includes(a.status) && (
          <div className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>Needs verified: {a.missing_documents.map((d) => labelOf(DOC_TYPE, d)).join(', ')}. It moves to <b>Ready for Submission</b> automatically once all are approved.</span>
          </div>
        )}
      </Panel>

      <div className={mobile ? 'space-y-4' : 'grid gap-4 lg:grid-cols-2'}>
        <Panel title="Loan details">
          <dl className="divide-y">
            <DetailRow label="Requested">{money(a.requested_amount)} · {a.tenure_months} months</DetailRow>
            {a.approved_amount && <DetailRow label="Sanctioned">{money(a.approved_amount)} @ {a.interest_rate}%</DetailRow>}
            {a.disbursed_amount && <DetailRow label="Disbursed">{money(a.disbursed_amount)} on {dateTime(a.disbursed_at)}</DetailRow>}
            <DetailRow label="Purpose">{a.purpose}</DetailRow>
            <DetailRow label="Bank reference">{a.bank_reference}</DetailRow>
            <DetailRow label="Handled by">{a.employee_name}</DetailRow>
            <DetailRow label="Submitted">{a.submitted_at ? dateTime(a.submitted_at) : null}</DetailRow>
            {a.rejection_reason && <DetailRow label="Rejection reason"><span className="text-rose-600">{a.rejection_reason}</span></DetailRow>}
            <DetailRow label="Created">{dateTime(a.created_at)}</DetailRow>
          </dl>
        </Panel>

        <Panel title="Required documents" description="As specified by the bank scheme" bodyClassName="p-0">
          {!a.required_documents.length ? <EmptyState title="No documents required" /> : (
            <ul className="divide-y">
              {a.required_documents.map((t) => {
                const d = latestDoc(t)
                return (
                  <li key={t} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                    <span>{labelOf(DOC_TYPE, t)}</span>
                    <span className="flex items-center gap-2">
                      <StatusBadge options={DOC_STATUS} value={d?.status ?? 'MISSING'} />
                      {d && <Button size="icon-xs" variant="ghost" onClick={() => setPreview(d)} aria-label="View"><Eye /></Button>}
                      {!isAdmin && (!d || d.status === 'REJECTED') && <Button size="icon-xs" variant="ghost" onClick={() => setUploading(t)} aria-label="Upload"><Upload /></Button>}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Status history" description="Every change is recorded with who made it" bodyClassName="p-0">
        <ol className="p-4">
          {history.data?.map((h) => (
            <li key={h.id} className="relative border-l pb-4 pl-5 last:pb-0">
              <span className={cn('absolute top-1.5 -left-[5px] size-2.5 rounded-full border-2 border-card', ADMIN_ONLY.has(h.to_status) ? 'bg-emerald-500' : 'bg-primary')} />
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {h.from_status_display && <><span className="text-muted-foreground">{h.from_status_display}</span><span className="text-muted-foreground">→</span></>}
                <StatusBadge options={APP_STATUS} value={h.to_status} />
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">{dateTime(h.created_at)} · {h.changed_by_name}</div>
              {h.remarks && <p className="mt-1 text-sm">{h.remarks}</p>}
            </li>
          ))}
        </ol>
      </Panel>

      <TransitionDialog app={a} target={target} onOpenChange={(o) => !o && setTarget(null)} />
      <UploadDocumentDialog open={!!uploading} onOpenChange={(o) => !o && setUploading(null)} leadId={a.lead} leadName={a.lead_name} applicationId={a.id} defaultType={uploading ?? undefined} />
      <DocumentPreviewDialog doc={preview} onOpenChange={(o) => !o && setPreview(null)} />
      <ScheduleFollowUpDialog open={scheduling} onOpenChange={setScheduling} leadId={a.lead} leadName={a.lead_name} applicationId={a.id} />
    </div>
  )
}
