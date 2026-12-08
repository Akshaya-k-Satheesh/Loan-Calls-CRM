import { CalendarPlus, PhoneCall } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { FormField } from '@/components/common/FormField'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useApiMutation } from '@/hooks/useApiMutation'
import { cn } from '@/lib/utils'
import { callsApi } from '@/services/endpoints'
import type { CallLog } from '@/types'
import { CALL_STATUSES } from '@/utils/constants'
import { localInput } from '@/utils/format'

const QUICK = [
  { label: 'In 1 hour', at: () => new Date(Date.now() + 3600e3) },
  { label: 'This evening', at: () => { const d = new Date(); d.setHours(18, 0, 0, 0); return d < new Date() ? new Date(Date.now() + 3600e3) : d } },
  { label: 'Tomorrow 10 AM', at: () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return d } },
  { label: 'In 3 days', at: () => { const d = new Date(); d.setDate(d.getDate() + 3); d.setHours(11, 0, 0, 0); return d } },
]

const TONE_CLASS: Record<string, string> = {
  green: 'data-[on=true]:border-emerald-500 data-[on=true]:bg-emerald-50 data-[on=true]:text-emerald-800',
  red: 'data-[on=true]:border-rose-500 data-[on=true]:bg-rose-50 data-[on=true]:text-rose-800',
  amber: 'data-[on=true]:border-amber-500 data-[on=true]:bg-amber-50 data-[on=true]:text-amber-900',
  blue: 'data-[on=true]:border-blue-500 data-[on=true]:bg-blue-50 data-[on=true]:text-blue-800',
  violet: 'data-[on=true]:border-violet-500 data-[on=true]:bg-violet-50 data-[on=true]:text-violet-800',
  slate: 'data-[on=true]:border-slate-500 data-[on=true]:bg-slate-100 data-[on=true]:text-slate-800',
  neutral: 'data-[on=true]:border-zinc-500 data-[on=true]:bg-zinc-100 data-[on=true]:text-zinc-800',
}

/**
 * Staff call outcome form. A client_ref (idempotency key) is generated once per dialog session so
 * double-clicks or network retries can never be counted as two calls.
 */
export function LogCallDialog({ open, onOpenChange, lead, followupId, onLogged }: {
  open: boolean; onOpenChange: (o: boolean) => void; lead: { id: number; name: string; phone: string }; followupId?: number; onLogged?: (c: CallLog) => void
}) {
  const [status, setStatus] = useState('')
  const [remarks, setRemarks] = useState('')
  const [minutes, setMinutes] = useState('')
  const [seconds, setSeconds] = useState('')
  const [followUp, setFollowUp] = useState('')
  const [error, setError] = useState('')
  const clientRef = useMemo(() => (open ? crypto.randomUUID() : ''), [open])

  useEffect(() => {
    if (open) {
      setStatus(''); setRemarks(''); setMinutes(''); setSeconds(''); setFollowUp(''); setError('')
    }
  }, [open])

  const needsFollowUp = status === 'CALL_BACK_LATER'
  const unreached = ['NO_ANSWER', 'SWITCHED_OFF'].includes(status)

  const save = useApiMutation(
    () => callsApi.create({
      lead: lead.id, status, remarks, client_ref: clientRef,
      duration_seconds: unreached ? 0 : Number(minutes || 0) * 60 + Number(seconds || 0),
      next_follow_up_at: followUp ? new Date(followUp).toISOString() : null,
      ...(followupId ? { followup_id: followupId } : {}),
    }),
    {
      success: (c) => (c.duplicate ? null : `Call logged: ${c.status_display}`),
      invalidate: [['calls'], ['lead'], ['leads'], ['followups'], ['performance']],
      onSuccess: (c) => {
        if (c.duplicate) toast.info('This call was already recorded — it was not counted twice.')
        onLogged?.(c)
        onOpenChange(false)
      },
    },
  )

  const submit = () => {
    if (!status) return setError('Choose the call outcome')
    if (needsFollowUp && !followUp) return setError('Pick a callback time for “Call Back Later”')
    if (followUp && new Date(followUp) < new Date()) return setError('Follow-up time must be in the future')
    setError('')
    save.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><PhoneCall className="size-4 text-primary" /> Log call</DialogTitle>
          <DialogDescription>{lead.name} · <a className="text-primary hover:underline" href={`tel:${lead.phone}`}>{lead.phone}</a></DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-[13px] font-medium">Outcome<span className="text-rose-500">*</span></p>
            <div className="grid grid-cols-2 gap-2">
              {CALL_STATUSES.map((s) => (
                <button key={s.value} type="button" data-on={status === s.value} onClick={() => setStatus(s.value)}
                  className={cn('rounded-lg border px-3 py-2 text-left text-sm font-medium transition hover:bg-muted', TONE_CLASS[s.tone ?? 'neutral'])}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          {!unreached && (
            <FormField label="Call duration" htmlFor="min">
              <div className="flex items-center gap-2">
                <Input id="min" type="number" min={0} max={240} placeholder="0" value={minutes} onChange={(e) => setMinutes(e.target.value)} className="w-20" />
                <span className="text-sm text-muted-foreground">min</span>
                <Input type="number" min={0} max={59} placeholder="0" value={seconds} onChange={(e) => setSeconds(e.target.value)} className="w-20" aria-label="Seconds" />
                <span className="text-sm text-muted-foreground">sec</span>
              </div>
            </FormField>
          )}
          <FormField label="Remarks" htmlFor="remarks">
            <Textarea id="remarks" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="What did the customer say?" />
          </FormField>
          <FormField label={needsFollowUp ? 'Callback time' : 'Schedule follow-up'} htmlFor="fu" required={needsFollowUp}>
            <Input id="fu" type="datetime-local" value={followUp} min={localInput(new Date())} onChange={(e) => setFollowUp(e.target.value)} />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {QUICK.map((q) => (
                <button key={q.label} type="button" onClick={() => setFollowUp(localInput(q.at()))}
                  className="inline-flex items-center gap-1 rounded-md border bg-card px-2 py-1 text-xs hover:bg-muted">
                  <CalendarPlus className="size-3" /> {q.label}
                </button>
              ))}
              {followUp && <button type="button" onClick={() => setFollowUp('')} className="px-2 py-1 text-xs text-muted-foreground hover:text-foreground">Clear</button>}
            </div>
          </FormField>
          {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save call'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
