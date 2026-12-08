export type Tone = 'neutral' | 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'teal' | 'slate'

export interface Option {
  value: string
  label: string
  tone?: Tone
}

const map = (opts: Option[]) => Object.fromEntries(opts.map((o) => [o.value, o])) as Record<string, Option>

export const LEAD_STATUSES: Option[] = [
  { value: 'NEW', label: 'New', tone: 'blue' },
  { value: 'CONTACTED', label: 'Contacted', tone: 'slate' },
  { value: 'INTERESTED', label: 'Interested', tone: 'green' },
  { value: 'FOLLOW_UP', label: 'Follow-up', tone: 'amber' },
  { value: 'NOT_INTERESTED', label: 'Not Interested', tone: 'red' },
  { value: 'NOT_ELIGIBLE', label: 'Not Eligible', tone: 'neutral' },
  { value: 'INVALID', label: 'Invalid Number', tone: 'neutral' },
  { value: 'DOCUMENTS_PENDING', label: 'Documents Pending', tone: 'violet' },
  { value: 'APPLICATION', label: 'Application in Progress', tone: 'teal' },
  { value: 'CONVERTED', label: 'Converted', tone: 'green' },
  { value: 'LOST', label: 'Lost', tone: 'neutral' },
]

export const CALL_STATUSES: Option[] = [
  { value: 'INTERESTED', label: 'Interested', tone: 'green' },
  { value: 'NOT_INTERESTED', label: 'Not Interested', tone: 'red' },
  { value: 'NO_ANSWER', label: 'No Answer', tone: 'slate' },
  { value: 'BUSY', label: 'Busy', tone: 'amber' },
  { value: 'CALL_BACK_LATER', label: 'Call Back Later', tone: 'blue' },
  { value: 'WRONG_NUMBER', label: 'Wrong Number', tone: 'neutral' },
  { value: 'SWITCHED_OFF', label: 'Switched Off', tone: 'slate' },
  { value: 'NOT_ELIGIBLE', label: 'Not Eligible', tone: 'violet' },
]

export const LOAN_TYPES: Option[] = [
  { value: 'PERSONAL', label: 'Personal Loan' },
  { value: 'HOME', label: 'Home Loan' },
  { value: 'VEHICLE', label: 'Vehicle Loan' },
  { value: 'BUSINESS', label: 'Business Loan' },
  { value: 'EDUCATION', label: 'Education Loan' },
  { value: 'GOLD', label: 'Gold Loan' },
  { value: 'LAP', label: 'Loan Against Property' },
]

export const EMPLOYMENT_TYPES: Option[] = [
  { value: 'SALARIED', label: 'Salaried' },
  { value: 'SELF_EMPLOYED', label: 'Self-employed' },
  { value: 'BUSINESS', label: 'Business Owner' },
  { value: 'PROFESSIONAL', label: 'Professional' },
  { value: 'RETIRED', label: 'Retired' },
  { value: 'OTHER', label: 'Other' },
]

export const LEAD_SOURCES: Option[] = [
  { value: 'WEBSITE', label: 'Website' },
  { value: 'REFERRAL', label: 'Referral' },
  { value: 'SOCIAL', label: 'Social Media' },
  { value: 'WALK_IN', label: 'Walk-in' },
  { value: 'CAMPAIGN', label: 'Campaign' },
  { value: 'PARTNER', label: 'Partner' },
  { value: 'IMPORT', label: 'Bulk Import' },
  { value: 'OTHER', label: 'Other' },
]

export const DOC_TYPES: Option[] = [
  { value: 'NATIONAL_ID', label: 'National ID' },
  { value: 'TAX_ID', label: 'Tax ID' },
  { value: 'SALARY_SLIP', label: 'Salary Slip' },
  { value: 'BANK_STATEMENT', label: 'Bank Statement' },
  { value: 'EMPLOYMENT_CERTIFICATE', label: 'Employment Certificate' },
  { value: 'ADDRESS_PROOF', label: 'Address Proof' },
  { value: 'OTHER', label: 'Other' },
]

export const DOC_STATUSES: Option[] = [
  { value: 'PENDING', label: 'Pending', tone: 'amber' },
  { value: 'APPROVED', label: 'Approved', tone: 'green' },
  { value: 'REJECTED', label: 'Rejected', tone: 'red' },
  { value: 'MISSING', label: 'Not uploaded', tone: 'neutral' },
]

export const APP_STATUSES: Option[] = [
  { value: 'DRAFT', label: 'Draft', tone: 'neutral' },
  { value: 'DOCUMENTS_PENDING', label: 'Documents Pending', tone: 'amber' },
  { value: 'READY_FOR_SUBMISSION', label: 'Ready for Submission', tone: 'blue' },
  { value: 'SUBMITTED', label: 'Submitted to Bank', tone: 'violet' },
  { value: 'UNDER_REVIEW', label: 'Under Review', tone: 'violet' },
  { value: 'APPROVED', label: 'Approved', tone: 'teal' },
  { value: 'REJECTED', label: 'Rejected', tone: 'red' },
  { value: 'DISBURSED', label: 'Disbursed', tone: 'green' },
  { value: 'CLOSED', label: 'Closed', tone: 'slate' },
]
export const APP_PIPELINE = ['DRAFT', 'DOCUMENTS_PENDING', 'READY_FOR_SUBMISSION', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'DISBURSED', 'CLOSED']

export const FOLLOWUP_TYPES: Option[] = [
  { value: 'CALL', label: 'Call back' },
  { value: 'DOCUMENT_COLLECTION', label: 'Document collection' },
  { value: 'MEETING', label: 'Meeting' },
  { value: 'APPLICATION', label: 'Loan application follow-up' },
  { value: 'OTHER', label: 'Other' },
]

export const FOLLOWUP_STATUSES: Option[] = [
  { value: 'PENDING', label: 'Pending', tone: 'amber' },
  { value: 'COMPLETED', label: 'Completed', tone: 'green' },
  { value: 'CANCELLED', label: 'Cancelled', tone: 'neutral' },
]

export const ASSIGNMENT_METHODS: Option[] = [
  { value: 'MANUAL', label: 'Manual', tone: 'blue' },
  { value: 'BULK', label: 'Bulk', tone: 'violet' },
  { value: 'AUTO', label: 'Auto-distribution', tone: 'teal' },
  { value: 'REASSIGN', label: 'Reassignment', tone: 'amber' },
  { value: 'UNASSIGN', label: 'Unassigned', tone: 'neutral' },
  { value: 'IMPORT', label: 'Import', tone: 'slate' },
]

export const LEAD_STATUS = map(LEAD_STATUSES)
export const CALL_STATUS = map(CALL_STATUSES)
export const APP_STATUS = map(APP_STATUSES)
export const DOC_STATUS = map(DOC_STATUSES)
export const DOC_TYPE = map(DOC_TYPES)
export const FOLLOWUP_STATUS = map(FOLLOWUP_STATUSES)
export const ASSIGNMENT_METHOD = map(ASSIGNMENT_METHODS)
export const LOAN_TYPE = map(LOAN_TYPES)
export const EMPLOYMENT_TYPE = map(EMPLOYMENT_TYPES)

export const labelOf = (opts: Record<string, Option>, v: string | null | undefined) => (v ? opts[v]?.label ?? v : '—')
