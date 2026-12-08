import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { FormField } from '@/components/common/FormField'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useApiMutation } from '@/hooks/useApiMutation'
import { fieldErrors } from '@/services/api'
import { employeesApi } from '@/services/endpoints'
import type { Employee } from '@/types'
import { isoDate } from '@/utils/format'

const strongPassword = z.string().min(8, 'At least 8 characters').regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number')

const schema = z.object({
  full_name: z.string().trim().min(2, 'Enter the full name'),
  email: z.string().trim().email('Enter a valid email'),
  phone: z.string().optional(),
  designation: z.string().min(1),
  department: z.string().min(1),
  daily_target: z.coerce.number<string | number>().int().min(0).max(1000),
  joined_on: z.string().min(1),
  password: z.union([z.literal(''), strongPassword]),
})
type Values = z.output<typeof schema>
type Input = z.input<typeof schema>

export function EmployeeFormDialog({ open, onOpenChange, employee }: { open: boolean; onOpenChange: (o: boolean) => void; employee?: Employee }) {
  const editing = !!employee
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm<Input, unknown, Values>({ resolver: zodResolver(schema) })
  useEffect(() => {
    if (open) reset({
      full_name: employee?.full_name ?? '', email: employee?.email ?? '', phone: employee?.phone ?? '',
      designation: employee?.designation ?? 'Telecaller', department: employee?.department ?? 'Sales',
      daily_target: employee?.daily_target ?? 100, joined_on: employee?.joined_on ?? isoDate(), password: '',
    })
  }, [open, employee, reset])

  const save = useApiMutation(
    (v: Values) => {
      const body = { ...v, ...(v.password ? {} : { password: undefined }) }
      return editing ? employeesApi.update({ id: employee!.id, ...body }) : employeesApi.create(body)
    },
    {
      success: editing ? 'Employee updated' : 'Employee created — they will be asked to change the password at first login',
      invalidate: [['employees'], ['employee'], ['assignments']],
      onSuccess: () => onOpenChange(false),
      onError: (err) => { Object.entries(fieldErrors(err)).forEach(([k, m]) => setError(k as keyof Values, { message: m })) },
    },
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit ${employee.full_name}` : 'Add employee'}</DialogTitle>
          <DialogDescription>Creates a Staff login with access only to their assigned customers.</DialogDescription>
        </DialogHeader>
        <form id="emp-form" className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit((v) => save.mutate(v))} noValidate>
          <FormField label="Full name" htmlFor="full_name" required error={errors.full_name?.message} className="sm:col-span-2">
            <Input id="full_name" {...register('full_name')} aria-invalid={!!errors.full_name} />
          </FormField>
          <FormField label="Email (login)" htmlFor="email" required error={errors.email?.message}>
            <Input id="email" type="email" {...register('email')} aria-invalid={!!errors.email} />
          </FormField>
          <FormField label="Phone" htmlFor="phone"><Input id="phone" {...register('phone')} /></FormField>
          <FormField label="Designation" htmlFor="designation"><Input id="designation" {...register('designation')} /></FormField>
          <FormField label="Department" htmlFor="department"><Input id="department" {...register('department')} /></FormField>
          <FormField label="Daily call target" htmlFor="daily_target" error={errors.daily_target?.message}>
            <Input id="daily_target" type="number" min={0} {...register('daily_target')} />
          </FormField>
          <FormField label="Joined on" htmlFor="joined_on"><Input id="joined_on" type="date" {...register('joined_on')} /></FormField>
          <FormField label={editing ? 'New password' : 'Temporary password'} htmlFor="password" required={!editing}
            error={errors.password?.message} hint={editing ? 'Leave blank to keep the current password' : 'Min 8 chars with letters and numbers'} className="sm:col-span-2">
            <Input id="password" type="password" autoComplete="new-password" {...register('password')} aria-invalid={!!errors.password} />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" form="emp-form" disabled={save.isPending}>{save.isPending ? 'Saving…' : editing ? 'Save' : 'Create employee'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Set today's (or a specific day's) target for one employee, or the default target for many. */
export function TargetDialog({ open, onOpenChange, employee, employeeIds }: {
  open: boolean; onOpenChange: (o: boolean) => void; employee?: Employee; employeeIds?: number[]
}) {
  const [date, setDate] = useState(isoDate())
  const [target, setTarget] = useState('100')
  const [asDefault, setAsDefault] = useState(false)
  useEffect(() => {
    if (open) { setDate(isoDate()); setTarget(String(employee?.target_today ?? 100)); setAsDefault(false) }
  }, [open, employee])

  const save = useApiMutation(
    () => employee && !asDefault
      ? employeesApi.setTarget(employee.id, { date, target_calls: Number(target) })
      : employeesApi.bulkTarget({ employee_ids: employee ? [employee.id] : employeeIds, date, target_calls: Number(target), set_default: asDefault }),
    { success: 'Target updated', invalidate: [['employees'], ['employee'], ['performance'], ['assignments']], onSuccess: () => onOpenChange(false) },
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Daily call target</DialogTitle>
          <DialogDescription>{employee ? employee.full_name : employeeIds?.length ? `${employeeIds.length} selected employees` : 'All active employees'}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FormField label="Calls per day" htmlFor="tc"><Input id="tc" type="number" min={0} max={1000} value={target} onChange={(e) => setTarget(e.target.value)} /></FormField>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-primary" checked={asDefault} onChange={(e) => setAsDefault(e.target.checked)} />
            Make this the default daily target
          </label>
          {!asDefault && <FormField label="For date" htmlFor="td"><Input id="td" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></FormField>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!target || save.isPending} onClick={() => save.mutate()}>Save target</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ResetPasswordDialog({ employee, onOpenChange }: { employee: Employee | null; onOpenChange: (o: boolean) => void }) {
  const [pw, setPw] = useState('')
  useEffect(() => { setPw('') }, [employee])
  const valid = strongPassword.safeParse(pw).success
  const save = useApiMutation(() => employeesApi.resetPassword(employee!.id, pw), {
    success: 'Password reset. The employee must change it at next login.', onSuccess: () => onOpenChange(false),
  })
  return (
    <Dialog open={!!employee} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Reset password</DialogTitle>
          <DialogDescription>{employee?.full_name}</DialogDescription>
        </DialogHeader>
        <FormField label="New temporary password" htmlFor="npw" hint="Min 8 chars with letters and numbers">
          <Input id="npw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </FormField>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!valid || save.isPending} onClick={() => save.mutate()}>Reset password</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
