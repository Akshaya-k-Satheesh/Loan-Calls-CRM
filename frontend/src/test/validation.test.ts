import { leadSchema } from '@/features/leads/LeadFormDialog'

const base = {
  name: 'Ravi Kumar', phone: '+91 98765 43210', email: '', employment_type: 'SALARIED', monthly_income: '50000',
  required_amount: '200000', loan_type: 'PERSONAL', source: 'OTHER', status: 'NEW',
}

describe('lead form validation', () => {
  it('accepts a valid lead and coerces numbers', () => {
    const r = leadSchema.safeParse(base)
    expect(r.success).toBe(true)
    if (r.success) expect(r.data.monthly_income).toBe(50000)
  })
  it('rejects a short name, bad phone and bad email', () => {
    const r = leadSchema.safeParse({ ...base, name: 'R', phone: 'abc', email: 'nope' })
    expect(r.success).toBe(false)
    const fields = r.error!.issues.map((i) => i.path[0])
    expect(fields).toEqual(expect.arrayContaining(['name', 'phone', 'email']))
  })
  it('rejects negative amounts', () => {
    expect(leadSchema.safeParse({ ...base, required_amount: -5 }).success).toBe(false)
  })
})
