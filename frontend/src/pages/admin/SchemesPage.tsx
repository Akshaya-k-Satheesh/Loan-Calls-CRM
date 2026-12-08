import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { FilterSelect, SearchInput, Toolbar } from '@/components/common/Filters'
import { FormField, NativeSelect } from '@/components/common/FormField'
import { PageHeader, Panel } from '@/components/common/PageHeader'
import { EmptyState, ErrorState, ListSkeleton } from '@/components/common/States'
import { Pill } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { usePortal } from '@/context/PortalContext'
import { useApiMutation } from '@/hooks/useApiMutation'
import { useBankOptions } from '@/hooks/useLookups'
import { useUrlState } from '@/hooks/useUrlState'
import { cn } from '@/lib/utils'
import { fieldErrors } from '@/services/api'
import { schemesApi } from '@/services/endpoints'
import type { LoanScheme } from '@/types'
import { DOC_TYPE, DOC_TYPES, EMPLOYMENT_TYPE, EMPLOYMENT_TYPES, LOAN_TYPES, labelOf } from '@/utils/constants'
import { moneyShort } from '@/utils/format'

const num = z.coerce.number<string | number>()
const schema = z.object({
  bank: z.string().min(1, 'Choose a bank'),
  name: z.string().trim().min(2, 'Enter the scheme name'),
  loan_type: z.string(),
  description: z.string().optional(),
  interest_rate_min: num.min(0).max(60),
  interest_rate_max: num.min(0).max(60),
  min_amount: num.min(0),
  max_amount: num.min(0),
  min_tenure_months: num.int().min(1),
  max_tenure_months: num.int().min(1),
  min_monthly_income: num.min(0),
  processing_fee_pct: num.min(0).max(10),
  eligibility_notes: z.string().optional(),
  is_active: z.boolean(),
  required_documents: z.array(z.string()),
  eligible_employment_types: z.array(z.string()),
}).refine((v) => v.max_amount >= v.min_amount, { path: ['max_amount'], message: 'Must be ≥ minimum amount' })
  .refine((v) => v.interest_rate_max >= v.interest_rate_min, { path: ['interest_rate_max'], message: 'Must be ≥ minimum rate' })
  .refine((v) => v.max_tenure_months >= v.min_tenure_months, { path: ['max_tenure_months'], message: 'Must be ≥ minimum tenure' })
type Values = z.output<typeof schema>
type Input = z.input<typeof schema>

const DEFAULTS = { search: '', bank: '', loan_type: '' }

export default function SchemesPage() {
  const { mobile } = usePortal()
  const [f, setF] = useUrlState(DEFAULTS)
  const [form, setForm] = useState<{ scheme?: LoanScheme } | null>(null)
  const [deleting, setDeleting] = useState<LoanScheme | null>(null)
  const { options: banks } = useBankOptions()
  const list = useQuery({ queryKey: ['schemes', f], queryFn: () => schemesApi.list({ ...f, page_size: 200 }) })
  const remove = useApiMutation((s: LoanScheme) => schemesApi.remove(s.id), { success: 'Scheme deleted', invalidate: [['schemes'], ['banks']] })

  return (
    <div className="space-y-5">
      <PageHeader title="Loan Schemes" description="Bank-specific products with eligibility rules, rates, limits and required documents."
        actions={<Button onClick={() => setForm({})}><Plus /> Add scheme</Button>} />
      <Panel bodyClassName="p-0">
        <Toolbar>
          <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search schemes…" />
          <FilterSelect value={f.bank} onChange={(v) => setF({ bank: v })} options={banks} placeholder="Bank" allLabel="All banks" />
          <FilterSelect value={f.loan_type} onChange={(v) => setF({ loan_type: v })} options={LOAN_TYPES} placeholder="Loan type" allLabel="All loan types" />
        </Toolbar>
        {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : !list.data ? <ListSkeleton /> : !list.data.results.length ? <EmptyState title="No schemes match" /> : (
          <div className={cn('grid gap-3 p-3', !mobile && 'md:grid-cols-2 xl:grid-cols-3')}>
            {list.data.results.map((s) => (
              <article key={s.id} className={cn('flex flex-col rounded-xl border bg-card p-4', !s.is_active && 'opacity-60')}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-primary">{s.bank_name}</div>
                    <h3 className="font-semibold">{s.name}</h3>
                    <div className="text-xs text-muted-foreground">{s.loan_type_display}</div>
                  </div>
                  <div className="flex gap-0.5">
                    <Button size="icon-xs" variant="ghost" onClick={() => setForm({ scheme: s })} aria-label="Edit"><Pencil /></Button>
                    <Button size="icon-xs" variant="ghost" onClick={() => setDeleting(s)} aria-label="Delete"><Trash2 /></Button>
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-muted/50 p-2.5 text-center text-xs">
                  <div><dt className="text-muted-foreground">Rate</dt><dd className="font-semibold tabular">{Number(s.interest_rate_min)}–{Number(s.interest_rate_max)}%</dd></div>
                  <div><dt className="text-muted-foreground">Amount</dt><dd className="font-semibold tabular">{moneyShort(s.min_amount)}–{moneyShort(s.max_amount)}</dd></div>
                  <div><dt className="text-muted-foreground">Tenure</dt><dd className="font-semibold tabular">{s.min_tenure_months}–{s.max_tenure_months}m</dd></div>
                </dl>
                <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                  <p>Min income {moneyShort(s.min_monthly_income)}/mo · {s.eligible_employment_types.length ? s.eligible_employment_types.map((t) => labelOf(EMPLOYMENT_TYPE, t)).join(', ') : 'All employment types'}</p>
                  <p>Fee {Number(s.processing_fee_pct)}% · {s.application_count} application{s.application_count === 1 ? '' : 's'}</p>
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  {s.required_documents.map((d) => <Pill key={d} tone="slate" dot={false}>{labelOf(DOC_TYPE, d)}</Pill>)}
                </div>
              </article>
            ))}
          </div>
        )}
      </Panel>
      <SchemeDialog state={form} onClose={() => setForm(null)} banks={banks} />
      <ConfirmDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)} destructive confirmLabel="Delete"
        title={`Delete ${deleting?.name}?`} description="Schemes with applications can’t be deleted — deactivate them instead." onConfirm={() => remove.mutateAsync(deleting!)} />
    </div>
  )
}

function SchemeDialog({ state, onClose, banks }: { state: { scheme?: LoanScheme } | null; onClose: () => void; banks: { value: string; label: string }[] }) {
  const s = state?.scheme
  const { register, handleSubmit, reset, setError, watch, setValue, formState: { errors } } = useForm<Input, unknown, Values>({ resolver: zodResolver(schema) })
  useEffect(() => {
    if (!state) return
    reset({
      bank: s ? String(s.bank) : '', name: s?.name ?? '', loan_type: s?.loan_type ?? 'PERSONAL', description: s?.description ?? '',
      interest_rate_min: Number(s?.interest_rate_min ?? 10), interest_rate_max: Number(s?.interest_rate_max ?? 15),
      min_amount: Number(s?.min_amount ?? 50000), max_amount: Number(s?.max_amount ?? 2500000),
      min_tenure_months: s?.min_tenure_months ?? 12, max_tenure_months: s?.max_tenure_months ?? 60,
      min_monthly_income: Number(s?.min_monthly_income ?? 20000), processing_fee_pct: Number(s?.processing_fee_pct ?? 1),
      eligibility_notes: s?.eligibility_notes ?? '', is_active: s?.is_active ?? true,
      required_documents: s?.required_documents ?? ['NATIONAL_ID'], eligible_employment_types: s?.eligible_employment_types ?? [],
    })
  }, [state, s, reset])

  const save = useApiMutation((v: Values) => {
    const body = { ...v, bank: Number(v.bank) }
    return s ? schemesApi.update({ id: s.id, ...body }) : schemesApi.create(body)
  }, {
    success: s ? 'Scheme updated' : 'Scheme added', invalidate: [['schemes'], ['banks']], onSuccess: onClose,
    onError: (e) => { Object.entries(fieldErrors(e)).forEach(([k, m]) => setError(k as keyof Values, { message: m })) },
  })
  const toggleIn = (field: 'required_documents' | 'eligible_employment_types', v: string) => {
    const cur = watch(field) ?? []
    setValue(field, cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v])
  }
  const err = (k: keyof Values) => errors[k]?.message as string | undefined

  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{s ? `Edit ${s.name}` : 'Add loan scheme'}</DialogTitle></DialogHeader>
        <form id="scheme-form" className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit((v) => save.mutate(v))} noValidate>
          <FormField label="Bank" htmlFor="sb" required error={err('bank')}>
            <NativeSelect id="sb" {...register('bank')}><option value="">Select bank…</option>{banks.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}</NativeSelect>
          </FormField>
          <FormField label="Scheme name" htmlFor="sn" required error={err('name')}><Input id="sn" {...register('name')} /></FormField>
          <FormField label="Loan type" htmlFor="slt"><NativeSelect id="slt" {...register('loan_type')}>{LOAN_TYPES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</NativeSelect></FormField>
          <FormField label="Processing fee (%)" htmlFor="pf" error={err('processing_fee_pct')}><Input id="pf" type="number" step="0.05" {...register('processing_fee_pct')} /></FormField>
          <FormField label="Interest rate min (%)" htmlFor="rmin" error={err('interest_rate_min')}><Input id="rmin" type="number" step="0.05" {...register('interest_rate_min')} /></FormField>
          <FormField label="Interest rate max (%)" htmlFor="rmax" error={err('interest_rate_max')}><Input id="rmax" type="number" step="0.05" {...register('interest_rate_max')} /></FormField>
          <FormField label="Minimum amount (₹)" htmlFor="amin" error={err('min_amount')}><Input id="amin" type="number" {...register('min_amount')} /></FormField>
          <FormField label="Maximum amount (₹)" htmlFor="amax" error={err('max_amount')}><Input id="amax" type="number" {...register('max_amount')} /></FormField>
          <FormField label="Min tenure (months)" htmlFor="tmin" error={err('min_tenure_months')}><Input id="tmin" type="number" {...register('min_tenure_months')} /></FormField>
          <FormField label="Max tenure (months)" htmlFor="tmax" error={err('max_tenure_months')}><Input id="tmax" type="number" {...register('max_tenure_months')} /></FormField>
          <FormField label="Min monthly income (₹)" htmlFor="minc" error={err('min_monthly_income')}><Input id="minc" type="number" {...register('min_monthly_income')} /></FormField>
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><Switch checked={watch('is_active')} onCheckedChange={(v) => setValue('is_active', v)} /> Active</label>
          <FormField label="Eligible employment types" hint="None selected = open to all" className="sm:col-span-2">
            <div className="flex flex-wrap gap-1.5">{EMPLOYMENT_TYPES.map((t) => <Chip key={t.value} on={(watch('eligible_employment_types') ?? []).includes(t.value)} onClick={() => toggleIn('eligible_employment_types', t.value)}>{t.label}</Chip>)}</div>
          </FormField>
          <FormField label="Required documents" className="sm:col-span-2">
            <div className="flex flex-wrap gap-1.5">{DOC_TYPES.map((t) => <Chip key={t.value} on={(watch('required_documents') ?? []).includes(t.value)} onClick={() => toggleIn('required_documents', t.value)}>{t.label}</Chip>)}</div>
          </FormField>
          <FormField label="Description" htmlFor="sd" className="sm:col-span-2"><Textarea id="sd" rows={2} {...register('description')} /></FormField>
          <FormField label="Eligibility notes" htmlFor="en" className="sm:col-span-2"><Textarea id="en" rows={2} {...register('eligibility_notes')} /></FormField>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="scheme-form" disabled={save.isPending}>Save scheme</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={cn('rounded-full border px-3 py-1 text-xs font-medium transition', on ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>
      {children}
    </button>
  )
}
