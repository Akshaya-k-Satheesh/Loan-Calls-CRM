import { useState } from 'react'
import { FormField, NativeSelect } from '@/components/common/FormField'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useApiMutation } from '@/hooks/useApiMutation'
import { useEmployeeOptions } from '@/hooks/useLookups'
import { assignmentsApi } from '@/services/endpoints'

/** Manual / bulk assignment and reassignment of selected leads. */
export function AssignDialog({ open, onOpenChange, leadIds, onDone, currentEmployeeId }: {
  open: boolean; onOpenChange: (o: boolean) => void; leadIds: number[]; onDone?: () => void; currentEmployeeId?: number | null
}) {
  const { employees } = useEmployeeOptions()
  const [emp, setEmp] = useState('')
  const [note, setNote] = useState('')
  const assign = useApiMutation(
    () => assignmentsApi.assign({ lead_ids: leadIds, employee_id: Number(emp), note }),
    {
      success: (r) => `Assigned ${r.assigned} lead(s) to ${r.employee}${r.skipped ? ` (${r.skipped} already assigned)` : ''}`,
      invalidate: [['leads'], ['lead'], ['assignments'], ['employees']],
      onSuccess: () => {
        onOpenChange(false)
        setEmp('')
        setNote('')
        onDone?.()
      },
    },
  )
  const n = leadIds.length
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{currentEmployeeId ? 'Reassign lead' : `Assign ${n} lead${n === 1 ? '' : 's'}`}</DialogTitle>
          <DialogDescription>Previous assignments are kept in the lead’s history.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FormField label="Employee" htmlFor="emp" required>
            <NativeSelect id="emp" value={emp} onChange={(e) => setEmp(e.target.value)}>
              <option value="">Select employee…</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id} disabled={e.id === currentEmployeeId}>
                  {e.full_name} · {e.assigned_leads} leads · {e.calls_today}/{e.target_today} calls today
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField label="Note" htmlFor="note" hint="Optional, e.g. ‘Rebalanced workload’">
            <Input id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!emp || assign.isPending} onClick={() => assign.mutate()}>{assign.isPending ? 'Assigning…' : 'Assign'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
