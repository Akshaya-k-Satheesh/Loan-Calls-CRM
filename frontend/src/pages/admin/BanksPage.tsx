import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Landmark, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { DataTable } from '@/components/common/DataTable'
import { SearchInput, Toolbar } from '@/components/common/Filters'
import { FormField } from '@/components/common/FormField'
import { PageHeader, Panel } from '@/components/common/PageHeader'
import { EmptyState } from '@/components/common/States'
import { Pill } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { usePortal } from '@/context/PortalContext'
import { useApiMutation } from '@/hooks/useApiMutation'
import { fieldErrors } from '@/services/api'
import { banksApi } from '@/services/endpoints'
import type { Bank } from '@/types'

const schema = z.object({
  name: z.string().trim().min(2, 'Enter the bank name'),
  code: z.string().trim().min(2, 'Short code, e.g. HDFC').max(20),
  branch: z.string().optional(),
  contact_person: z.string().optional(),
  contact_phone: z.string().optional(),
  contact_email: z.union([z.literal(''), z.string().email('Enter a valid email')]),
  address: z.string().optional(),
  is_active: z.boolean(),
})
type Values = z.infer<typeof schema>

export default function BanksPage() {
  const { to } = usePortal()
  const [search, setSearch] = useState('')
  const [form, setForm] = useState<{ bank?: Bank } | null>(null)
  const [deleting, setDeleting] = useState<Bank | null>(null)
  const list = useQuery({ queryKey: ['banks', search], queryFn: () => banksApi.list({ search, page_size: 100 }) })
  const remove = useApiMutation((b: Bank) => banksApi.remove(b.id), { success: 'Bank deleted', invalidate: [['banks']] })

  return (
    <div className="space-y-5">
      <PageHeader title="Banks" description="Partner banks the company submits loan applications to."
        actions={<Button onClick={() => setForm({})}><Plus /> Add bank</Button>} />
      <Panel bodyClassName="p-0">
        <Toolbar><SearchInput value={search} onChange={setSearch} placeholder="Search banks…" /></Toolbar>
        <DataTable
          columns={[
            { key: 'n', header: 'Bank', cell: (b) => <div className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-lg bg-blue-50 text-blue-600"><Landmark className="size-4" /></span><div><div className="font-medium">{b.name}</div><div className="text-xs text-muted-foreground">{b.code}{b.branch ? ` · ${b.branch}` : ''}</div></div></div> },
            { key: 'c', header: 'Contact', cell: (b) => <div><div>{b.contact_person || '—'}</div><div className="text-xs text-muted-foreground">{[b.contact_phone, b.contact_email].filter(Boolean).join(' · ')}</div></div> },
            { key: 's', header: 'Schemes', cell: (b) => <Link to={to(`/schemes?bank=${b.id}`)} className="text-primary hover:underline" onClick={(e) => e.stopPropagation()}>{b.scheme_count}</Link> },
            { key: 'a', header: 'Active applications', cell: (b) => <span className="tabular">{b.active_applications}</span> },
            { key: 'st', header: 'Status', cell: (b) => <Pill tone={b.is_active ? 'green' : 'neutral'}>{b.is_active ? 'Active' : 'Inactive'}</Pill> },
            { key: 'x', header: '', className: 'text-right', cell: (b) => <div className="flex justify-end gap-1"><Button size="icon-sm" variant="ghost" onClick={() => setForm({ bank: b })} aria-label="Edit"><Pencil /></Button><Button size="icon-sm" variant="ghost" onClick={() => setDeleting(b)} aria-label="Delete"><Trash2 /></Button></div> },
          ]}
          rows={list.data?.results} loading={list.isLoading} error={list.error} onRetry={list.refetch}
          onRowClick={(b) => setForm({ bank: b })}
          empty={<EmptyState icon={Landmark} title="No banks yet" />}
          mobileCard={(b) => (
            <div className="flex items-center justify-between gap-2">
              <div><div className="font-medium">{b.name}</div><div className="text-xs text-muted-foreground">{b.code} · {b.scheme_count} schemes · {b.active_applications} active apps</div></div>
              <Pill tone={b.is_active ? 'green' : 'neutral'}>{b.is_active ? 'Active' : 'Inactive'}</Pill>
            </div>
          )}
        />
      </Panel>
      <BankDialog state={form} onClose={() => setForm(null)} />
      <ConfirmDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)} destructive confirmLabel="Delete"
        title={`Delete ${deleting?.name}?`} description="Banks with schemes or applications can’t be deleted — deactivate them instead."
        onConfirm={() => remove.mutateAsync(deleting!)} />
    </div>
  )
}

function BankDialog({ state, onClose }: { state: { bank?: Bank } | null; onClose: () => void }) {
  const bank = state?.bank
  const { register, handleSubmit, reset, setError, watch, setValue, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema) })
  useEffect(() => {
    if (state) reset({
      name: bank?.name ?? '', code: bank?.code ?? '', branch: bank?.branch ?? '', contact_person: bank?.contact_person ?? '',
      contact_phone: bank?.contact_phone ?? '', contact_email: bank?.contact_email ?? '', address: bank?.address ?? '', is_active: bank?.is_active ?? true,
    })
  }, [state, bank, reset])
  const save = useApiMutation((v: Values) => (bank ? banksApi.update({ id: bank.id, ...v }) : banksApi.create(v)), {
    success: bank ? 'Bank updated' : 'Bank added', invalidate: [['banks'], ['schemes']], onSuccess: onClose,
    onError: (e) => { Object.entries(fieldErrors(e)).forEach(([k, m]) => setError(k as keyof Values, { message: m })) },
  })
  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>{bank ? `Edit ${bank.name}` : 'Add bank'}</DialogTitle></DialogHeader>
        <form id="bank-form" className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit((v) => save.mutate(v))} noValidate>
          <FormField label="Bank name" htmlFor="bn" required error={errors.name?.message}><Input id="bn" {...register('name')} /></FormField>
          <FormField label="Code" htmlFor="bc" required error={errors.code?.message}><Input id="bc" {...register('code')} /></FormField>
          <FormField label="Branch" htmlFor="bb"><Input id="bb" {...register('branch')} /></FormField>
          <FormField label="Contact person" htmlFor="cp"><Input id="cp" {...register('contact_person')} /></FormField>
          <FormField label="Contact phone" htmlFor="cph"><Input id="cph" {...register('contact_phone')} /></FormField>
          <FormField label="Contact email" htmlFor="ce" error={errors.contact_email?.message}><Input id="ce" type="email" {...register('contact_email')} /></FormField>
          <FormField label="Address" htmlFor="ad" className="sm:col-span-2"><Textarea id="ad" rows={2} {...register('address')} /></FormField>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><Switch checked={watch('is_active')} onCheckedChange={(v) => setValue('is_active', v)} /> Active</label>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="bank-form" disabled={save.isPending}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
