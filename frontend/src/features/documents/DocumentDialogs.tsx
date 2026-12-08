import { CheckCircle2, Download, FileText, Upload, XCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { FormField, NativeSelect } from '@/components/common/FormField'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/context/AuthContext'
import { useApiMutation } from '@/hooks/useApiMutation'
import { cn } from '@/lib/utils'
import { downloadFile, errorMessage, fetchObjectUrl } from '@/services/api'
import { documentsApi } from '@/services/endpoints'
import type { CustomerDocument } from '@/types'
import { DOC_STATUS, DOC_TYPES } from '@/utils/constants'
import { dateTime, fileSize } from '@/utils/format'

const INVALIDATE = [['documents'], ['lead'], ['applications'], ['application']]
const MAX_MB = 10

export function UploadDocumentDialog({ open, onOpenChange, leadId, leadName, applicationId, defaultType }: {
  open: boolean; onOpenChange: (o: boolean) => void; leadId: number; leadName: string; applicationId?: number; defaultType?: string
}) {
  const [docType, setDocType] = useState('NATIONAL_ID')
  const [title, setTitle] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (open) { setDocType(defaultType ?? 'NATIONAL_ID'); setTitle(''); setFile(null); setError('') }
  }, [open, defaultType])

  const upload = useApiMutation(
    () => {
      const fd = new FormData()
      fd.append('lead', String(leadId))
      fd.append('doc_type', docType)
      fd.append('title', title)
      fd.append('file', file!)
      if (applicationId) fd.append('application', String(applicationId))
      return documentsApi.upload(fd)
    },
    { success: 'Document uploaded — awaiting verification', invalidate: INVALIDATE, onSuccess: () => onOpenChange(false) },
  )

  const pick = (f: File | undefined) => {
    if (!f) return
    if (!/\.(pdf|jpe?g|png|webp)$/i.test(f.name)) return setError('Only PDF, JPG, PNG or WEBP files are allowed.')
    if (f.size > MAX_MB * 1024 * 1024) return setError(`File is larger than ${MAX_MB} MB.`)
    setError('')
    setFile(f)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Upload document</DialogTitle>
          <DialogDescription>{leadName}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FormField label="Document type" htmlFor="doc-type">
            <NativeSelect id="doc-type" value={docType} onChange={(e) => setDocType(e.target.value)}>
              {DOC_TYPES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
            </NativeSelect>
          </FormField>
          <FormField label="Title" htmlFor="doc-title" hint="Optional, e.g. ‘March 2026 payslip’">
            <Input id="doc-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} />
          </FormField>
          <div>
            <button type="button" onClick={() => input.current?.click()}
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]) }}
              className={cn('flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed p-6 text-sm transition hover:border-primary/50 hover:bg-accent/40', file && 'border-primary/40 bg-accent/30')}>
              <Upload className="size-6 text-primary" />
              {file ? <span className="font-medium">{file.name} · {fileSize(file.size)}</span> : <span className="text-muted-foreground">Tap to choose or drop a file (PDF/image, max {MAX_MB} MB)</span>}
            </button>
            <input ref={input} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,image/*" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} />
            {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!file || upload.isPending} onClick={() => upload.mutate()}>{upload.isPending ? 'Uploading…' : 'Upload'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Preview (image/PDF via authenticated blob URL) with admin approve / reject controls. */
export function DocumentPreviewDialog({ doc, onOpenChange }: { doc: CustomerDocument | null; onOpenChange: (o: boolean) => void }) {
  const { isAdmin } = useAuth()
  const [url, setUrl] = useState<string | null>(null)
  const [loadErr, setLoadErr] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [remarks, setRemarks] = useState('')

  useEffect(() => {
    setRejecting(false)
    setRemarks('')
    setLoadErr('')
    if (!doc) return
    let objectUrl: string | null = null
    let cancelled = false
    setUrl(null)
    fetchObjectUrl(documentsApi.downloadUrl(doc.id))
      .then((u) => { objectUrl = u; if (!cancelled) setUrl(u) })
      .catch((e) => !cancelled && setLoadErr(errorMessage(e)))
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [doc])

  const verify = useApiMutation(
    (decision: 'APPROVED' | 'REJECTED') => documentsApi.verify(doc!.id, decision, remarks),
    {
      success: (r) => `Document ${r.status === 'APPROVED' ? 'approved' : 'rejected'}${r.advanced_applications?.length ? ` · ${r.advanced_applications.join(', ')} moved to Ready for Submission` : ''}`,
      invalidate: INVALIDATE,
      onSuccess: () => onOpenChange(false),
    },
  )

  return (
    <Dialog open={!!doc} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-3xl">
        {doc && (
          <>
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center gap-2">{doc.doc_type_display} <StatusBadge options={DOC_STATUS} value={doc.status} /></DialogTitle>
              <DialogDescription>
                {doc.lead_name} · uploaded by {doc.uploaded_by_name ?? '—'} · {dateTime(doc.created_at)}
              </DialogDescription>
            </DialogHeader>
            <div className="grid min-h-64 place-items-center overflow-hidden rounded-lg border bg-muted/40">
              {loadErr ? <p className="p-6 text-sm text-rose-600">{loadErr}</p>
                : !url ? <div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  : doc.is_image ? <img src={url} alt={doc.doc_type_display} className="max-h-[60dvh] w-auto object-contain" />
                    : doc.content_type === 'application/pdf' ? <iframe src={url} title={doc.original_name} className="h-[60dvh] w-full bg-white" />
                      : <div className="flex flex-col items-center gap-2 p-8 text-sm text-muted-foreground"><FileText className="size-8" />Preview not available</div>}
            </div>
            {doc.remarks && <p className="rounded-lg bg-muted/50 p-3 text-sm"><span className="font-medium">Remarks:</span> {doc.remarks}</p>}
            {doc.verified_at && <p className="text-xs text-muted-foreground">Verified by {doc.verified_by_name} on {dateTime(doc.verified_at)}</p>}
            {isAdmin && rejecting && (
              <FormField label="Reason for rejection" htmlFor="rej" required>
                <Textarea id="rej" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="e.g. Image is blurred, please re-upload" autoFocus />
              </FormField>
            )}
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => downloadFile(documentsApi.downloadUrl(doc.id), undefined, doc.original_name).catch((e) => toast.error(errorMessage(e)))}>
                <Download /> Download
              </Button>
              {isAdmin && doc.status !== 'REJECTED' && (
                rejecting ? (
                  <Button variant="destructive" disabled={!remarks.trim() || verify.isPending} onClick={() => verify.mutate('REJECTED')}><XCircle /> Confirm reject</Button>
                ) : (
                  <Button variant="destructive" onClick={() => setRejecting(true)}><XCircle /> Reject</Button>
                )
              )}
              {isAdmin && doc.status !== 'APPROVED' && !rejecting && (
                <Button disabled={verify.isPending} onClick={() => verify.mutate('APPROVED')} className="bg-emerald-600 hover:bg-emerald-600/90"><CheckCircle2 /> Approve</Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
