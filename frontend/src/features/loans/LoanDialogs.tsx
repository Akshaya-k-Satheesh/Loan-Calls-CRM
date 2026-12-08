import { useQuery } from '@tanstack/react-query'
import { Check, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { FormField } from '@/components/common/FormField'
import { Pill } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useApiMutation } from '@/hooks/useApiMutation'
import { useDebounce } from '@/hooks/useDebounce'
import { cn } from '@/lib/utils'
import { applicationsApi, leadsApi, schemesApi } from '@/services/endpoints'
import type { LoanApplication } from '@/types'
import { APP_STATUS, LOAN_TYPE, labelOf } from '@/utils/constants'
import { money, moneyShort } from '@/utils/format'

type LeadLite = { id: number; name: string; phone: string; required_amount: string }

function LeadPicker({ onPick }: { onPick: (l: LeadLite) => void }) {
  const [q, setQ] = useState('')
  const search = useDebounce(q)
  const { data, isFetching } = useQuery({
    queryKey: ['leads', 'picker', search],
    queryFn: () => leadsApi.list({ search, page_size: 8, assignment_status: 'ASSIGNED' }),
  })
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input autoFocus placeholder="Search customer by name or phone" className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <ul className={cn('max-h-64 divide-y overflow-y-auto rounded-lg border', isFetching && 'opacity-60')}>
        {data?.results.map((l) => (
          <li key={l.id}>
            <button type="button" onClick={() => onPick(l)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted">
              <span><span className="font-medium">{l.name}</span><span className="block text-xs text-muted-foreground">{l.phone} · {l.loan_type_display}</span></span>
              <span className="text-xs text-muted-foreground">{moneyShort(l.required_amount)}</span>
            </button>
          </li>
        ))}
        {data && !data.results.length && <li className="p-4 text-center text-sm text-muted-foreground">No assigned customers match.</li>}
      </ul>
    </div>
  )
}

/** Create an application: pick an eligible bank scheme for the customer (eligibility computed server-side). */
export function NewApplicationDialog({ open, onOpenChange, lead: fixedLead, onCreated }: {
  open: boolean; onOpenChange: (o: boolean) => void; lead?: LeadLite; onCreated?: (a: LoanApplication) => void
}) {
  const [lead, setLead] = useState<LeadLite | undefined>(fixedLead)
  const [schemeId, setSchemeId] = useState<number | null>(null)
  const [amount, setAmount] = useState('')
  const [tenure, setTenure] = useState('36')
  const [purpose, setPurpose] = useState('')
  useEffect(() => {
    if (open) {
      setLead(fixedLead); setSchemeId(null); setPurpose('')
      setAmount(fixedLead ? String(Math.round(Number(fixedLead.required_amount))) : ''); setTenure('36')
    }
  }, [open, fixedLead])

  const schemes = useQuery({
    queryKey: ['schemes', 'eligible', lead?.id, amount],
    queryFn: () => schemesApi.eligible(lead!.id, amount || undefined),
    enabled: open && !!lead,
  })
  const scheme = schemes.data?.find((s) => s.id === schemeId)

  const create = useApiMutation(
    () => applicationsApi.create({ lead: lead!.id, scheme: schemeId, requested_amount: amount, tenure_months: Number(tenure), purpose }),
    {
      success: (a) => `Application ${a.application_no} created`,
      invalidate: [['applications'], ['lead'], ['leads']],
      onSuccess: (a) => { onOpenChange(false); onCreated?.(a) },
    },
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New loan application</DialogTitle>
          <DialogDescription>{lead ? `${lead.name} · ${lead.phone}` : 'Choose the customer first.'}</DialogDescription>
        </DialogHeader>
        {!lead ? (
          <LeadPicker onPick={(l) => { setLead(l); setAmount(String(Math.round(Number(l.required_amount)))) }} />
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="Loan amount (₹)" htmlFor="amt" required>
                <Input id="amt" type="number" min={1} step={10000} value={amount} onChange={(e) => setAmount(e.target.value)} />
              </FormField>
              <FormField label="Tenure (months)" htmlFor="ten" required hint={scheme ? `${scheme.min_tenure_months}–${scheme.max_tenure_months} months` : undefined}>
                <Input id="ten" type="number" min={1} value={tenure} onChange={(e) => setTenure(e.target.value)} />
              </FormField>
              <FormField label="Purpose" htmlFor="purpose">
                <Input id="purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
              </FormField>
            </div>
            <div>
              <p className="mb-2 text-[13px] font-medium">Bank scheme<span className="text-rose-500">*</span></p>
              {schemes.isLoading ? <p className="text-sm text-muted-foreground">Checking eligibility…</p> : (
                <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {schemes.data?.map((s) => (
                    <li key={s.id}>
                      <button type="button" disabled={!s.eligible} onClick={() => setSchemeId(s.id)}
                        className={cn('w-full rounded-lg border p-3 text-left text-sm transition', s.eligible ? 'hover:border-primary/50' : 'cursor-not-allowed opacity-60',
                          schemeId === s.id && 'border-primary bg-accent ring-1 ring-primary')}>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-medium">{s.bank_name} · {s.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {labelOf(LOAN_TYPE, s.loan_type)} · {s.interest_rate_min}–{s.interest_rate_max}% · {moneyShort(s.min_amount)}–{moneyShort(s.max_amount)}
                            </div>
                          </div>
                          {schemeId === s.id ? <Check className="size-4 text-primary" /> : s.eligible ? <Pill tone="green">Eligible</Pill> : <Pill tone="neutral">Not eligible</Pill>}
                        </div>
                        {!s.eligible && s.issues?.length ? <p className="mt-1 text-xs text-rose-600">{s.issues.join(' ')}</p> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
        <DialogFooter>
          {lead && !fixedLead && <Button variant="ghost" className="mr-auto" onClick={() => setLead(undefined)}>Change customer</Button>}
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!lead || !schemeId || !amount || !tenure || create.isPending} onClick={() => create.mutate()}>
            {create.isPending ? 'Creating…' : 'Create application'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Move an application to its next status. Fields shown depend on the target status. */
export function TransitionDialog({ app, target, onOpenChange }: { app: LoanApplication; target: string | null; onOpenChange: (o: boolean) => void }) {
  const [remarks, setRemarks] = useState('')
  const [bankRef, setBankRef] = useState('')
  const [approved, setApproved] = useState('')
  const [rate, setRate] = useState('')
  const [disbursed, setDisbursed] = useState('')
  const [reason, setReason] = useState('')
  useEffect(() => {
    if (!target) return
    setRemarks(''); setReason('')
    setBankRef(app.bank_reference || '')
    setApproved(String(Math.round(Number(app.requested_amount))))
    setRate('')
    setDisbursed(app.approved_amount ? String(Math.round(Number(app.approved_amount))) : '')
  }, [target, app])

  const move = useApiMutation(
    () => applicationsApi.transition({
      id: app.id, to_status: target!, remarks,
      ...(target === 'SUBMITTED' || target === 'UNDER_REVIEW' ? { bank_reference: bankRef } : {}),
      ...(target === 'APPROVED' ? { approved_amount: approved, interest_rate: rate } : {}),
      ...(target === 'DISBURSED' ? { disbursed_amount: disbursed } : {}),
      ...(target === 'REJECTED' ? { rejection_reason: reason } : {}),
    }),
    {
      success: (a) => `${a.application_no} → ${a.status_display}`,
      invalidate: [['applications'], ['application'], ['lead'], ['leads']],
      onSuccess: () => onOpenChange(false),
    },
  )
  const label = labelOf(APP_STATUS, target)
  const invalid = (target === 'REJECTED' && !reason.trim()) || (target === 'APPROVED' && (!rate || !approved))

  return (
    <Dialog open={!!target} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Move to “{label}”</DialogTitle>
          <DialogDescription>{app.application_no} · {app.lead_name} · {app.bank_name}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {(target === 'SUBMITTED' || target === 'UNDER_REVIEW') && (
            <FormField label="Bank reference no." htmlFor="ref"><Input id="ref" value={bankRef} onChange={(e) => setBankRef(e.target.value)} /></FormField>
          )}
          {target === 'APPROVED' && (
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Sanctioned amount (₹)" htmlFor="appr" required hint={`Requested ${money(app.requested_amount)}`}>
                <Input id="appr" type="number" min={1} value={approved} onChange={(e) => setApproved(e.target.value)} />
              </FormField>
              <FormField label="Interest rate (%)" htmlFor="rate" required>
                <Input id="rate" type="number" step="0.05" min={0} value={rate} onChange={(e) => setRate(e.target.value)} />
              </FormField>
            </div>
          )}
          {target === 'DISBURSED' && (
            <FormField label="Disbursed amount (₹)" htmlFor="disb" required hint={`Sanctioned ${money(app.approved_amount)}`}>
              <Input id="disb" type="number" min={1} value={disbursed} onChange={(e) => setDisbursed(e.target.value)} />
            </FormField>
          )}
          {target === 'REJECTED' && (
            <FormField label="Rejection reason" htmlFor="reason" required>
              <Textarea id="reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
            </FormField>
          )}
          <FormField label="Remarks" htmlFor="tr-remarks" hint="Saved in the status history">
            <Textarea id="tr-remarks" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant={target === 'REJECTED' ? 'destructive' : 'default'} disabled={invalid || move.isPending} onClick={() => move.mutate()}>
            {move.isPending ? 'Updating…' : `Confirm ${label}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
