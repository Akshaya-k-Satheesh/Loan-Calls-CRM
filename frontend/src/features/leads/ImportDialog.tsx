import { Download, FileSpreadsheet, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { FormField, NativeSelect } from '@/components/common/FormField'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useApiMutation } from '@/hooks/useApiMutation'
import { useEmployeeOptions } from '@/hooks/useLookups'
import { downloadFile, errorMessage } from '@/services/api'
import { leadsApi, type ImportResult } from '@/services/endpoints'
import { cn } from '@/lib/utils'

export function ImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [assign, setAssign] = useState('none')
  const [preview, setPreview] = useState<ImportResult | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const { options: employees } = useEmployeeOptions()

  const close = (o: boolean) => {
    onOpenChange(o)
    if (!o) {
      setFile(null)
      setPreview(null)
      setResult(null)
      setAssign('none')
    }
  }

  const run = useApiMutation(
    ({ dry }: { dry: boolean }) => {
      const fd = new FormData()
      fd.append('file', file!)
      fd.append('dry_run', String(dry))
      if (!dry && assign === 'auto') fd.append('auto_distribute', 'true')
      if (!dry && assign !== 'auto' && assign !== 'none') fd.append('assign_to', assign)
      return leadsApi.import(fd)
    },
    {
      invalidate: [['leads'], ['assignments']],
      success: (r) => (r.dry_run ? null : `Imported ${r.created} lead${r.created === 1 ? '' : 's'}`),
      onSuccess: (r) => (r.dry_run ? setPreview(r) : setResult(r)),
    },
  )

  const shown = result ?? preview
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Bulk import leads</DialogTitle>
          <DialogDescription>Upload a CSV or Excel file. Required columns: Name and Phone. Duplicates are skipped automatically.</DialogDescription>
        </DialogHeader>

        {!result && (
          <div className="space-y-4">
            <button type="button" onClick={() => input.current?.click()}
              className={cn('flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed p-6 text-sm transition hover:border-primary/50 hover:bg-accent/40', file && 'border-primary/40 bg-accent/30')}>
              <FileSpreadsheet className="size-8 text-primary" />
              {file ? <span className="font-medium">{file.name}</span> : <span className="text-muted-foreground">Choose a .csv or .xlsx file</span>}
            </button>
            <input ref={input} type="file" accept=".csv,.xlsx" hidden onChange={(e) => {
              setFile(e.target.files?.[0] ?? null)
              setPreview(null)
            }} />
            <Button variant="link" size="sm" className="h-auto p-0" onClick={() =>
              downloadFile('/leads/template/', undefined, 'lead_import_template.xlsx').catch((e) => toast.error(errorMessage(e)))}>
              <Download /> Download template
            </Button>
            <FormField label="After import" htmlFor="assign">
              <NativeSelect id="assign" value={assign} onChange={(e) => setAssign(e.target.value)}>
                <option value="none">Keep unassigned</option>
                <option value="auto">Auto-distribute across active employees</option>
                {employees.map((o) => <option key={o.value} value={o.value}>Assign all to {o.label}</option>)}
              </NativeSelect>
            </FormField>
          </div>
        )}

        {shown && (
          <div className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
            <div className="grid grid-cols-3 gap-2 text-center">
              <Stat label={shown.dry_run ? 'Ready to import' : 'Imported'} value={shown.dry_run ? shown.valid : shown.created} tone="text-emerald-600" />
              <Stat label="Duplicates" value={shown.duplicates.length} tone="text-amber-600" />
              <Stat label="Errors" value={shown.errors.length} tone="text-rose-600" />
            </div>
            {shown.assignment && <p className="text-muted-foreground">Assigned {shown.assignment.assigned} lead(s).</p>}
            {(shown.errors.length > 0 || shown.duplicates.length > 0) && (
              <ul className="max-h-48 space-y-1 overflow-y-auto text-xs">
                {shown.errors.map((e) => <li key={`e${e.row}`} className="text-rose-700">Row {e.row}: {e.errors.join(', ')}</li>)}
                {shown.duplicates.map((d) => <li key={`d${d.row}`} className="text-amber-700">Row {d.row} ({d.phone}): {d.reason}</li>)}
              </ul>
            )}
          </div>
        )}

        <DialogFooter>
          {result ? (
            <Button onClick={() => close(false)}>Done</Button>
          ) : (
            <>
              <Button variant="outline" disabled={!file || run.isPending} onClick={() => run.mutate({ dry: true })}>Validate</Button>
              <Button disabled={!file || run.isPending || (preview != null && preview.valid === 0)} onClick={() => run.mutate({ dry: false })}>
                <Upload /> {run.isPending ? 'Working…' : 'Import'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-lg bg-card p-2">
      <div className={cn('text-xl font-semibold tabular', tone)}>{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  )
}
