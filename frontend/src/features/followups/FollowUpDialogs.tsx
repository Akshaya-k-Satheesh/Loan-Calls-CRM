import { useEffect, useState } from 'react'
import { FormField, NativeSelect } from '@/components/common/FormField'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useApiMutation } from '@/hooks/useApiMutation'
import { followupsApi } from '@/services/endpoints'
import type { FollowUp } from '@/types'
import { FOLLOWUP_TYPES } from '@/utils/constants'
import { localInput } from '@/utils/format'

const INVALIDATE = [['followups'], ['lead'], ['leads']]

export function ScheduleFollowUpDialog({ open, onOpenChange, leadId, leadName, applicationId, existing }: {
  open: boolean; onOpenChange: (o: boolean) => void; leadId: number; leadName: string; applicationId?: number; existing?: FollowUp
}) {
  const [type, setType] = useState('CALL')
  const [when, setWhen] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    if (!open) return
    setType(existing?.type ?? (applicationId ? 'APPLICATION' : 'CALL'))
    setWhen(existing ? localInput(new Date(existing.scheduled_at)) : localInput(new Date(Date.now() + 24 * 3600e3)))
    setNotes(existing?.notes ?? '')
    setError('')
  }, [open, existing, applicationId])

  const save = useApiMutation(
    () => {
      const body = { lead: leadId, type, scheduled_at: new Date(when).toISOString(), notes, ...(applicationId ? { application: applicationId } : {}) }
      return existing ? followupsApi.update({ id: existing.id, ...body }) : followupsApi.create(body)
    },
    { success: existing ? 'Follow-up rescheduled' : 'Follow-up scheduled', invalidate: INVALIDATE, onSuccess: () => onOpenChange(false) },
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{existing ? 'Reschedule follow-up' : 'Schedule follow-up'}</DialogTitle>
          <DialogDescription>{leadName}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FormField label="Type" htmlFor="fu-type">
            <NativeSelect id="fu-type" value={type} onChange={(e) => setType(e.target.value)}>
              {FOLLOWUP_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </NativeSelect>
          </FormField>
          <FormField label="Date & time" htmlFor="fu-when" required error={error}>
            <Input id="fu-when" type="datetime-local" value={when} min={localInput(new Date())} onChange={(e) => setWhen(e.target.value)} />
          </FormField>
          <FormField label="Notes" htmlFor="fu-notes">
            <Textarea id="fu-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={save.isPending} onClick={() => {
            if (!when) return setError('Pick a date and time')
            if (new Date(when) < new Date()) return setError('Choose a time in the future')
            save.mutate()
          }}>{save.isPending ? 'Saving…' : 'Save'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function CloseFollowUpDialog({ followUp, mode, onOpenChange }: { followUp: FollowUp | null; mode: 'complete' | 'cancel'; onOpenChange: (o: boolean) => void }) {
  const [outcome, setOutcome] = useState('')
  useEffect(() => { setOutcome('') }, [followUp])
  const run = useApiMutation(
    () => (mode === 'complete' ? followupsApi.complete(followUp!.id, outcome) : followupsApi.cancel(followUp!.id, outcome)),
    { success: mode === 'complete' ? 'Follow-up completed' : 'Follow-up cancelled', invalidate: INVALIDATE, onSuccess: () => onOpenChange(false) },
  )
  return (
    <Dialog open={!!followUp} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{mode === 'complete' ? 'Complete follow-up' : 'Cancel follow-up'}</DialogTitle>
          <DialogDescription>{followUp?.type_display} · {followUp?.lead_name}</DialogDescription>
        </DialogHeader>
        <FormField label={mode === 'complete' ? 'Outcome' : 'Reason'} htmlFor="outcome">
          <Textarea id="outcome" rows={3} value={outcome} onChange={(e) => setOutcome(e.target.value)} />
        </FormField>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Back</Button>
          <Button variant={mode === 'cancel' ? 'destructive' : 'default'} disabled={run.isPending} onClick={() => run.mutate()}>
            {mode === 'complete' ? 'Mark complete' : 'Cancel follow-up'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
