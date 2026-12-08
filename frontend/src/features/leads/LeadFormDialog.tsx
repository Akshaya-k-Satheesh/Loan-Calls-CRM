import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { FormField, NativeSelect } from '@/components/common/FormField'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/context/AuthContext'
import { useApiMutation } from '@/hooks/useApiMutation'
import { useEmployeeOptions } from '@/hooks/useLookups'
import { fieldErrors } from '@/services/api'
import { leadsApi } from '@/services/endpoints'
import type { Lead } from '@/types'
import { EMPLOYMENT_TYPES, LEAD_SOURCES, LEAD_STATUSES, LOAN_TYPES } from '@/utils/constants'

export const leadSchema = z.object({
  name: z.string().trim().min(2, 'Enter the customer name'),
  phone: z.string().trim().regex(/^\+?[\d\s-]{7,20}$/, 'Enter a valid phone number'),
  alt_phone: z.string().trim().optional(),
  email: z.union([z.literal(''), z.string().trim().email('Enter a valid email')]),
  address: z.string().optional(),
  city: z.string().optional(),
  employment_type: z.string(),
  employer_name: z.string().optional(),
  monthly_income: z.coerce.number<string | number>().min(0, 'Must be 0 or more'),
  required_amount: z.coerce.number<string | number>().min(0, 'Must be 0 or more'),
  loan_type: z.string(),
  source: z.string(),
  status: z.string(),
  notes: z.string().optional(),
  assign_to: z.string().optional(),
})
type Values = z.output<typeof leadSchema>
type Input = z.input<typeof leadSchema>

const blank: Values = {
  name: '', phone: '', alt_phone: '', email: '', address: '', city: '', employment_type: 'SALARIED', employer_name: '',
  monthly_income: 0, required_amount: 0, loan_type: 'PERSONAL', source: 'OTHER', status: 'NEW', notes: '', assign_to: '',
}

export function LeadFormDialog({ open, onOpenChange, lead }: { open: boolean; onOpenChange: (o: boolean) => void; lead?: Lead }) {
  const { isAdmin } = useAuth()
  const { options: employees } = useEmployeeOptions()
  const editing = !!lead
  const form = useForm<Input, unknown, Values>({ resolver: zodResolver(leadSchema), defaultValues: blank })
  const { register, handleSubmit, reset, setError, formState: { errors } } = form

  useEffect(() => {
    if (open) {
      reset(lead ? {
        ...blank, ...lead, monthly_income: Number(lead.monthly_income), required_amount: Number(lead.required_amount), assign_to: '',
      } : blank)
    }
  }, [open, lead, reset])

  const save = useApiMutation(
    (v: Values) => {
      const { assign_to, ...body } = v
      return editing ? leadsApi.update({ id: lead!.id, ...body }) : leadsApi.create({ ...body, ...(assign_to ? { assign_to } : {}) })
    },
    {
      success: editing ? 'Customer updated' : 'Lead created',
      invalidate: [['leads'], ['lead'], ['assignments']],
      onSuccess: () => onOpenChange(false),
      onError: (err) => {
        const fe = fieldErrors(err)
        Object.entries(fe).forEach(([k, m]) => k in blank && setError(k as keyof Values, { message: m }))
        return false
      },
    },
  )

  const staffLocked = editing && !isAdmin // staff cannot change name/phone/source

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit customer' : 'New lead'}</DialogTitle>
          <DialogDescription>{editing ? 'Update customer details and loan requirements.' : 'Phone numbers are checked for duplicates.'}</DialogDescription>
        </DialogHeader>
        <form id="lead-form" onSubmit={handleSubmit((v) => save.mutate(v))} className="grid gap-4 sm:grid-cols-2" noValidate>
          <FormField label="Full name" htmlFor="name" required error={errors.name?.message}>
            <Input id="name" disabled={staffLocked} aria-invalid={!!errors.name} {...register('name')} />
          </FormField>
          <FormField label="Phone" htmlFor="phone" required error={errors.phone?.message}>
            <Input id="phone" inputMode="tel" disabled={staffLocked} aria-invalid={!!errors.phone} {...register('phone')} />
          </FormField>
          <FormField label="Email" htmlFor="email" error={errors.email?.message}>
            <Input id="email" type="email" aria-invalid={!!errors.email} {...register('email')} />
          </FormField>
          <FormField label="Alternate phone" htmlFor="alt_phone">
            <Input id="alt_phone" inputMode="tel" {...register('alt_phone')} />
          </FormField>
          <FormField label="Address" htmlFor="address" className="sm:col-span-2">
            <Input id="address" {...register('address')} />
          </FormField>
          <FormField label="City" htmlFor="city">
            <Input id="city" {...register('city')} />
          </FormField>
          <FormField label="Employment type" htmlFor="employment_type">
            <NativeSelect id="employment_type" {...register('employment_type')}>
              {EMPLOYMENT_TYPES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </NativeSelect>
          </FormField>
          <FormField label="Employer / business" htmlFor="employer_name">
            <Input id="employer_name" {...register('employer_name')} />
          </FormField>
          <FormField label="Monthly income (₹)" htmlFor="monthly_income" error={errors.monthly_income?.message}>
            <Input id="monthly_income" type="number" min={0} step="1000" {...register('monthly_income')} />
          </FormField>
          <FormField label="Required loan amount (₹)" htmlFor="required_amount" error={errors.required_amount?.message}>
            <Input id="required_amount" type="number" min={0} step="10000" {...register('required_amount')} />
          </FormField>
          <FormField label="Loan type" htmlFor="loan_type">
            <NativeSelect id="loan_type" {...register('loan_type')}>
              {LOAN_TYPES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </NativeSelect>
          </FormField>
          <FormField label="Lead source" htmlFor="source">
            <NativeSelect id="source" disabled={staffLocked} {...register('source')}>
              {LEAD_SOURCES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </NativeSelect>
          </FormField>
          <FormField label="Status" htmlFor="status">
            <NativeSelect id="status" {...register('status')}>
              {LEAD_STATUSES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </NativeSelect>
          </FormField>
          {isAdmin && !editing && (
            <FormField label="Assign to" htmlFor="assign_to" hint="Optional — leave unassigned to distribute later">
              <NativeSelect id="assign_to" {...register('assign_to')}>
                <option value="">Unassigned</option>
                {employees.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </NativeSelect>
            </FormField>
          )}
          <FormField label="Notes" htmlFor="notes" className="sm:col-span-2">
            <Textarea id="notes" rows={3} {...register('notes')} />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" form="lead-form" disabled={save.isPending}>{save.isPending ? 'Saving…' : editing ? 'Save changes' : 'Create lead'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
