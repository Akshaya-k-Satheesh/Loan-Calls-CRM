import { useQuery } from '@tanstack/react-query'
import {
  ArrowRightLeft, CalendarPlus, Check, Eye, FilePlus2, Mail, MapPin, Pencil, Phone, PhoneCall, Trash2, Upload, Wallet, X,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { DetailRow, PageHeader, Panel } from '@/components/common/PageHeader'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/States'
import { Pill, StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuth } from '@/context/AuthContext'
import { usePortal } from '@/context/PortalContext'
import { LogCallDialog } from '@/features/calls/LogCallDialog'
import { DocumentPreviewDialog, UploadDocumentDialog } from '@/features/documents/DocumentDialogs'
import { CloseFollowUpDialog, ScheduleFollowUpDialog } from '@/features/followups/FollowUpDialogs'
import { AssignDialog } from '@/features/leads/AssignDialog'
import { LeadFormDialog } from '@/features/leads/LeadFormDialog'
import { NewApplicationDialog } from '@/features/loans/LoanDialogs'
import { useApiMutation } from '@/hooks/useApiMutation'
import { applicationsApi, callsApi, documentsApi, followupsApi, leadsApi } from '@/services/endpoints'
import type { CustomerDocument, FollowUp } from '@/types'
import { APP_STATUS, ASSIGNMENT_METHOD, CALL_STATUS, DOC_STATUS, FOLLOWUP_STATUS, LEAD_STATUS } from '@/utils/constants'
import { dateTime, duration, money, moneyShort, smartDateTime } from '@/utils/format'

/** Customer 360: details, loan requirement, calls, follow-ups, documents, applications, assignment history. */
export default function LeadDetailPage() {
  const id = Number(useParams().id)
  const { isAdmin } = useAuth()
  const { to, mobile } = usePortal()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [calling, setCalling] = useState<{ followupId?: number } | null>(null)
  const [scheduling, setScheduling] = useState(false)
  const [closing, setClosing] = useState<{ fu: FollowUp; mode: 'complete' | 'cancel' } | null>(null)
  const [uploading, setUploading] = useState<string | null>(null)
  const [preview, setPreview] = useState<CustomerDocument | null>(null)
  const [applying, setApplying] = useState(false)
  const [assigning, setAssigning] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const lead = useQuery({ queryKey: ['lead', id], queryFn: () => leadsApi.get(id) })
  const calls = useQuery({ queryKey: ['calls', 'lead', id], queryFn: () => callsApi.list({ lead: id, page_size: 100 }), enabled: lead.isSuccess })
  const followups = useQuery({ queryKey: ['followups', 'lead', id], queryFn: () => followupsApi.list({ lead: id, page_size: 100, ordering: '-scheduled_at' }), enabled: lead.isSuccess })
  const docs = useQuery({ queryKey: ['documents', 'lead', id], queryFn: () => documentsApi.list({ lead: id, page_size: 100 }), enabled: lead.isSuccess })
  const checklist = useQuery({ queryKey: ['documents', 'checklist', id], queryFn: () => documentsApi.checklist(id), enabled: lead.isSuccess })
  const apps = useQuery({ queryKey: ['applications', 'lead', id], queryFn: () => applicationsApi.list({ lead: id, page_size: 50 }), enabled: lead.isSuccess })
  const history = useQuery({ queryKey: ['lead', id, 'assignments'], queryFn: () => leadsApi.assignments(id), enabled: lead.isSuccess && isAdmin })

  const remove = useApiMutation(() => leadsApi.remove(id), { success: 'Lead deleted', invalidate: [['leads']], onSuccess: () => navigate(to('/leads')) })

  if (lead.isLoading) return <PageSkeleton />
  if (lead.error || !lead.data) return <ErrorState error={lead.error} onRetry={lead.refetch} />
  const l = lead.data
  const pendingFU = followups.data?.results.filter((f) => f.status === 'PENDING') ?? []
  const canWork = !isAdmin // staff own the customer relationship; admins oversee
  const sideBySide = mobile ? 'space-y-4' : 'grid gap-4 lg:grid-cols-[340px_1fr]'

  return (
    <div className="space-y-5">
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2">{l.name} <StatusBadge options={LEAD_STATUS} value={l.status} /></span>}
        description={<span className="tabular">{l.phone}{l.assigned_to_name ? ` · Owner: ${l.assigned_to_name}` : ' · Unassigned'}</span>}
        actions={
          <>
            {canWork && <Button onClick={() => setCalling({})}><PhoneCall /> Log call</Button>}
            <Button variant="outline" asChild><a href={`tel:${l.phone}`}><Phone /> Call</a></Button>
            {canWork && <Button variant="outline" onClick={() => setApplying(true)}><Wallet /> New application</Button>}
            {isAdmin && <Button variant="outline" onClick={() => setAssigning(true)}><ArrowRightLeft /> {l.assigned_to ? 'Reassign' : 'Assign'}</Button>}
            <Button variant="outline" onClick={() => setEditing(true)}><Pencil /> Edit</Button>
            {isAdmin && <Button variant="ghost" size="icon" onClick={() => setDeleting(true)} aria-label="Delete lead"><Trash2 /></Button>}
          </>
        }
      />

      <div className={sideBySide}>
        <div className="space-y-4">
          <Panel title="Customer">
            <dl className="divide-y">
              <DetailRow label="Phone"><a className="text-primary hover:underline" href={`tel:${l.phone}`}>{l.phone}</a></DetailRow>
              {l.alt_phone && <DetailRow label="Alternate">{l.alt_phone}</DetailRow>}
              <DetailRow label="Email">{l.email ? <a className="inline-flex items-center gap-1 text-primary hover:underline" href={`mailto:${l.email}`}><Mail className="size-3" />{l.email}</a> : null}</DetailRow>
              <DetailRow label="Address">{[l.address, l.city].filter(Boolean).join(', ') ? <span className="inline-flex items-start gap-1"><MapPin className="mt-0.5 size-3 shrink-0" />{[l.address, l.city].filter(Boolean).join(', ')}</span> : null}</DetailRow>
              <DetailRow label="Employment">{l.employment_type_display}{l.employer_name ? ` · ${l.employer_name}` : ''}</DetailRow>
              <DetailRow label="Monthly income">{money(l.monthly_income)}</DetailRow>
              <DetailRow label="Source">{l.source_display}</DetailRow>
              <DetailRow label="Created">{dateTime(l.created_at)}</DetailRow>
            </dl>
          </Panel>
          <Panel title="Loan requirement">
            <div className="flex items-end justify-between">
              <div>
                <div className="text-2xl font-semibold tabular">{money(l.required_amount)}</div>
                <div className="text-sm text-muted-foreground">{l.loan_type_display}</div>
              </div>
              <div className="text-right text-xs text-muted-foreground">
                {l.call_count} call{l.call_count === 1 ? '' : 's'}<br />
                {l.last_called_at ? `last ${smartDateTime(l.last_called_at)}` : 'not called yet'}
              </div>
            </div>
            {l.notes && <p className="mt-3 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">{l.notes}</p>}
          </Panel>
          <Panel title="Document checklist" actions={canWork && <Button size="xs" variant="outline" onClick={() => setUploading('NATIONAL_ID')}><Upload /> Upload</Button>} bodyClassName="p-0">
            <ul className="divide-y">
              {checklist.data?.map((c) => (
                <li key={c.doc_type} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
                  <span>{c.label}</span>
                  <span className="flex items-center gap-2">
                    <StatusBadge options={DOC_STATUS} value={c.status} />
                    {canWork && (c.status === 'MISSING' || c.status === 'REJECTED') && (
                      <Button size="icon-xs" variant="ghost" onClick={() => setUploading(c.doc_type)} aria-label={`Upload ${c.label}`}><Upload /></Button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <Panel bodyClassName="p-0">
          <Tabs defaultValue="calls">
            <div className="scroll-thin overflow-x-auto border-b px-3 pt-3">
              <TabsList variant="line">
                <TabsTrigger value="calls">Calls <Count n={calls.data?.count} /></TabsTrigger>
                <TabsTrigger value="followups">Follow-ups <Count n={pendingFU.length || undefined} /></TabsTrigger>
                <TabsTrigger value="documents">Documents <Count n={docs.data?.count} /></TabsTrigger>
                <TabsTrigger value="applications">Loans <Count n={apps.data?.count} /></TabsTrigger>
                {isAdmin && <TabsTrigger value="history">Assignment history</TabsTrigger>}
              </TabsList>
            </div>

            <TabsContent value="calls">
              {!calls.data?.results.length ? <EmptyState icon={PhoneCall} title="No calls logged yet" action={canWork && <Button size="sm" onClick={() => setCalling({})}>Log the first call</Button>} /> : (
                <ol className="relative space-y-0 p-4">
                  {calls.data.results.map((c) => (
                    <li key={c.id} className="relative border-l pb-4 pl-5 last:pb-0">
                      <span className="absolute top-1.5 -left-[5px] size-2.5 rounded-full border-2 border-card bg-primary" />
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <StatusBadge options={CALL_STATUS} value={c.status} />
                        <span className="text-muted-foreground">{dateTime(c.called_at)} · {duration(c.duration_seconds)} · {c.employee_name}</span>
                        {!c.is_valid && <Pill tone="red">Voided</Pill>}
                      </div>
                      {c.remarks && <p className="mt-1 text-sm">{c.remarks}</p>}
                      {c.next_follow_up_at && <p className="mt-0.5 text-xs text-muted-foreground">Follow-up set for {smartDateTime(c.next_follow_up_at)}</p>}
                    </li>
                  ))}
                </ol>
              )}
            </TabsContent>

            <TabsContent value="followups">
              <div className="flex justify-end px-4 pt-3">
                <Button size="sm" variant="outline" onClick={() => setScheduling(true)} disabled={!l.assigned_to}><CalendarPlus /> Schedule</Button>
              </div>
              {!followups.data?.results.length ? <EmptyState title="No follow-ups" /> : (
                <ul className="divide-y">
                  {followups.data.results.map((fu) => (
                    <li key={fu.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3 text-sm">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 font-medium">
                          {fu.type_display}
                          <StatusBadge options={FOLLOWUP_STATUS} value={fu.status} />
                          {fu.is_overdue && <Pill tone="red">Overdue</Pill>}
                        </div>
                        <div className="text-xs text-muted-foreground">{smartDateTime(fu.scheduled_at)} · {fu.employee_name}{fu.application_no ? ` · ${fu.application_no}` : ''}</div>
                        {fu.notes && <p className="mt-1 text-muted-foreground">{fu.notes}</p>}
                        {fu.outcome && <p className="mt-1">→ {fu.outcome}</p>}
                      </div>
                      {fu.status === 'PENDING' && (
                        <div className="flex gap-1">
                          {canWork && fu.type === 'CALL' && <Button size="xs" onClick={() => setCalling({ followupId: fu.id })}><PhoneCall /> Call now</Button>}
                          <Button size="xs" variant="outline" onClick={() => setClosing({ fu, mode: 'complete' })}><Check /> Done</Button>
                          <Button size="icon-xs" variant="ghost" onClick={() => setClosing({ fu, mode: 'cancel' })} aria-label="Cancel follow-up"><X /></Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>

            <TabsContent value="documents">
              {canWork && <div className="flex justify-end px-4 pt-3"><Button size="sm" variant="outline" onClick={() => setUploading('NATIONAL_ID')}><Upload /> Upload document</Button></div>}
              {!docs.data?.results.length ? <EmptyState title="No documents uploaded" /> : (
                <ul className="divide-y">
                  {docs.data.results.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-2 px-4 py-3 text-sm">
                      <div className="min-w-0">
                        <div className="font-medium">{d.doc_type_display}{d.title && d.title !== d.doc_type_display ? ` · ${d.title}` : ''}</div>
                        <div className="truncate text-xs text-muted-foreground">{d.original_name} · {smartDateTime(d.created_at)}</div>
                        {d.status === 'REJECTED' && d.remarks && <div className="text-xs text-rose-600">{d.remarks}</div>}
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge options={DOC_STATUS} value={d.status} />
                        <Button size="icon-sm" variant="ghost" onClick={() => setPreview(d)} aria-label="Preview"><Eye /></Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>

            <TabsContent value="applications">
              {canWork && <div className="flex justify-end px-4 pt-3"><Button size="sm" variant="outline" onClick={() => setApplying(true)}><FilePlus2 /> New application</Button></div>}
              {!apps.data?.results.length ? <EmptyState icon={Wallet} title="No loan applications yet" /> : (
                <ul className="divide-y">
                  {apps.data.results.map((a) => (
                    <li key={a.id}>
                      <Link to={to(`/applications/${a.id}`)} className="flex items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-muted/40">
                        <div>
                          <div className="font-medium">{a.application_no} · {a.bank_name}</div>
                          <div className="text-xs text-muted-foreground">{a.scheme_name} · {moneyShort(a.requested_amount)} · {a.tenure_months} mo</div>
                        </div>
                        <StatusBadge options={APP_STATUS} value={a.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>

            {isAdmin && (
              <TabsContent value="history">
                {!history.data?.length ? <EmptyState title="Never assigned" /> : (
                  <ul className="divide-y">
                    {history.data.map((h) => (
                      <li key={h.id} className="px-4 py-3 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge options={ASSIGNMENT_METHOD} value={h.method} />
                          <span>{h.previous_employee_name ? `${h.previous_employee_name} → ` : ''}<span className="font-medium">{h.employee_name ?? 'Unassigned'}</span></span>
                        </div>
                        <div className="mt-0.5 text-xs text-muted-foreground">{dateTime(h.created_at)} by {h.assigned_by_name ?? 'System'}{h.note ? ` · ${h.note}` : ''}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </TabsContent>
            )}
          </Tabs>
        </Panel>
      </div>

      <LeadFormDialog open={editing} onOpenChange={setEditing} lead={l} />
      {calling && <LogCallDialog open onOpenChange={(o) => !o && setCalling(null)} lead={l} followupId={calling.followupId} />}
      <ScheduleFollowUpDialog open={scheduling} onOpenChange={setScheduling} leadId={l.id} leadName={l.name} />
      <CloseFollowUpDialog followUp={closing?.fu ?? null} mode={closing?.mode ?? 'complete'} onOpenChange={(o) => !o && setClosing(null)} />
      <UploadDocumentDialog open={!!uploading} onOpenChange={(o) => !o && setUploading(null)} leadId={l.id} leadName={l.name} defaultType={uploading ?? undefined} />
      <DocumentPreviewDialog doc={preview} onOpenChange={(o) => !o && setPreview(null)} />
      <NewApplicationDialog open={applying} onOpenChange={setApplying} lead={l} onCreated={(a) => navigate(to(`/applications/${a.id}`))} />
      <AssignDialog open={assigning} onOpenChange={setAssigning} leadIds={[l.id]} currentEmployeeId={l.assigned_to} />
      <ConfirmDialog open={deleting} onOpenChange={setDeleting} destructive confirmLabel="Delete lead" title={`Delete ${l.name}?`}
        description="Only leads without call or loan history can be deleted." onConfirm={() => remove.mutateAsync()} />
    </div>
  )
}

function Count({ n }: { n?: number }) {
  return n ? <span className="ml-1 rounded-md bg-muted px-1.5 text-xs tabular">{n}</span> : null
}
