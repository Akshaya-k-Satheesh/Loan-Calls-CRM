export type Role = 'ADMIN' | 'STAFF'

export interface User {
  id: number
  email: string
  full_name: string
  phone: string
  role: Role
  is_active: boolean
  must_change_password: boolean
  last_login: string | null
  employee_id: number | null
  employee_code: string | null
  daily_target: number | null
}

export interface Paginated<T> {
  count: number
  total_pages: number
  page: number
  page_size: number
  next: string | null
  previous: string | null
  results: T[]
}

export interface ApiError {
  message: string
  code: string
  errors: Record<string, string[] | string>
}

export interface Employee {
  id: number
  user_id: number
  employee_code: string
  full_name: string
  email: string
  phone: string
  designation: string
  department: string
  daily_target: number
  joined_on: string
  is_active: boolean
  last_login: string | null
  assigned_leads: number
  calls_today: number
  interested_today: number
  target_today: number
  created_at: string
}

export interface Lead {
  id: number
  name: string
  phone: string
  alt_phone: string
  email: string
  address: string
  city: string
  employment_type: string
  employment_type_display: string
  employer_name: string
  monthly_income: string
  required_amount: string
  loan_type: string
  loan_type_display: string
  source: string
  source_display: string
  status: string
  status_display: string
  notes: string
  assignment_status: 'ASSIGNED' | 'UNASSIGNED'
  assigned_to: number | null
  assigned_to_name: string | null
  assigned_at: string | null
  last_called_at: string | null
  last_call_status: string
  call_count: number
  pending_followups: number | null
  created_at: string
  updated_at: string
}

export interface Assignment {
  id: number
  lead: number
  lead_name: string
  lead_phone: string
  employee: number | null
  employee_name: string | null
  previous_employee: number | null
  previous_employee_name: string | null
  assigned_by_name: string | null
  method: string
  method_display: string
  note: string
  batch_id: string | null
  created_at: string
}

export interface CallLog {
  id: number
  lead: number
  lead_name: string
  lead_phone: string
  employee: number
  employee_name: string
  called_at: string
  status: string
  status_display: string
  remarks: string
  duration_seconds: number
  next_follow_up_at: string | null
  is_valid: boolean
  invalid_reason: string
  created_at: string
  duplicate?: boolean
}

export interface FollowUp {
  id: number
  lead: number
  lead_name: string
  lead_phone: string
  employee: number
  employee_name: string
  application: number | null
  application_no: string | null
  call: number | null
  type: string
  type_display: string
  scheduled_at: string
  notes: string
  status: 'PENDING' | 'COMPLETED' | 'CANCELLED'
  completed_at: string | null
  outcome: string
  is_overdue: boolean
  created_at: string
}

export interface CustomerDocument {
  id: number
  lead: number
  lead_name: string
  lead_phone: string
  assigned_to_name: string | null
  application: number | null
  application_no: string | null
  doc_type: string
  doc_type_display: string
  title: string
  original_name: string
  content_type: string
  size: number
  is_image: boolean
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  status_display: string
  remarks: string
  uploaded_by_name: string | null
  verified_by_name: string | null
  verified_at: string | null
  created_at: string
}

export interface Bank {
  id: number
  name: string
  code: string
  branch: string
  contact_person: string
  contact_phone: string
  contact_email: string
  address: string
  is_active: boolean
  scheme_count: number
  active_applications: number
  created_at: string
}

export interface LoanScheme {
  id: number
  bank: number
  bank_name: string
  name: string
  loan_type: string
  loan_type_display: string
  description: string
  interest_rate_min: string
  interest_rate_max: string
  min_amount: string
  max_amount: string
  min_tenure_months: number
  max_tenure_months: number
  min_monthly_income: string
  eligible_employment_types: string[]
  required_documents: string[]
  processing_fee_pct: string
  eligibility_notes: string
  is_active: boolean
  application_count: number
  // present on /eligible/
  eligible?: boolean
  issues?: string[]
  loan_type_match?: boolean
}

export interface Transition {
  value: string
  label: string
}

export interface LoanApplication {
  id: number
  application_no: string
  lead: number
  lead_name: string
  lead_phone: string
  scheme: number
  scheme_name: string
  bank: number
  bank_name: string
  loan_type: string
  employee: number | null
  employee_name: string | null
  requested_amount: string
  tenure_months: number
  purpose: string
  status: string
  status_display: string
  bank_reference: string
  approved_amount: string | null
  interest_rate: string | null
  disbursed_amount: string | null
  rejection_reason: string
  remarks: string
  submitted_at: string | null
  decided_at: string | null
  disbursed_at: string | null
  closed_at: string | null
  allowed_transitions: Transition[]
  required_documents: string[]
  missing_documents: string[] | null
  created_at: string
  updated_at: string
}

export interface StatusHistory {
  id: number
  from_status: string
  from_status_display: string | null
  to_status: string
  to_status_display: string
  changed_by_name: string
  remarks: string
  created_at: string
}

export interface ActivityLog {
  id: number
  actor_name: string | null
  action: string
  entity_type: string
  entity_id: string
  description: string
  created_at: string
}

export interface DayStats {
  date: string
  target: number
  completed_calls: number
  remaining_calls: number
  progress_pct: number
  interested: number
  not_interested: number
  by_status: Record<string, number>
  followups_due_today: number
  followups_overdue: number
  assigned_leads: number
  active_applications: number
}

export interface DailyCallPoint {
  date: string
  total: number
  interested: number
  not_interested: number
  unreached: number
}

export interface Performance {
  employee: { id: number; name: string; code: string }
  date_from: string
  date_to: string
  days: { date: string; target: number; calls: number; interested: number; achievement_pct: number }[]
  totals: {
    calls: number
    target: number
    achievement_pct: number
    interested: number
    not_interested: number
    conversion_pct: number
    applications: number
    approved: number
    disbursed: number
    avg_duration_seconds: number
  }
  by_status: Record<string, number>
  today?: DayStats
}
