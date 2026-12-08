import type {
  ActivityLog, Assignment, Bank, CallLog, CustomerDocument, DailyCallPoint, DayStats, Employee, FollowUp, Lead,
  LoanApplication, LoanScheme, Paginated, Performance, StatusHistory, User,
} from '@/types'
import { api, cleanParams } from './api'

type Params = Record<string, unknown>
const list = <T,>(url: string) => async (params: Params = {}) =>
  (await api.get<Paginated<T>>(url, { params: cleanParams(params) })).data
const get = <T,>(url: string) => async (id: number | string) => (await api.get<T>(`${url}${id}/`)).data
const create = <T,>(url: string) => async (body: unknown) => (await api.post<T>(url, body)).data
const update = <T,>(url: string) => async ({ id, ...body }: { id: number } & Record<string, unknown>) =>
  (await api.patch<T>(`${url}${id}/`, body)).data
const remove = (url: string) => async (id: number) => {
  await api.delete(`${url}${id}/`)
}

export const authApi = {
  login: async (email: string, password: string) =>
    (await api.post<{ access: string; refresh: string; user: User }>('/auth/login/', { email, password })).data,
  me: async () => (await api.get<User>('/auth/me/')).data,
  updateMe: async (body: Partial<Pick<User, 'full_name' | 'phone'>>) => (await api.patch<User>('/auth/me/', body)).data,
  logout: async (refresh: string) => api.post('/auth/logout/', { refresh }),
  changePassword: async (body: { current_password: string; new_password: string }) =>
    (await api.post('/auth/change-password/', body)).data,
}

export const employeesApi = {
  list: list<Employee>('/employees/'),
  get: get<Employee>('/employees/'),
  create: create<Employee>('/employees/'),
  update: update<Employee>('/employees/'),
  remove: remove('/employees/'),
  activate: async (id: number) => (await api.post<Employee>(`/employees/${id}/activate/`)).data,
  deactivate: async (id: number) => (await api.post<Employee>(`/employees/${id}/deactivate/`)).data,
  resetPassword: async (id: number, new_password: string) =>
    (await api.post(`/employees/${id}/reset-password/`, { new_password })).data,
  performance: async (id: number, params: Params = {}) =>
    (await api.get<Performance>(`/employees/${id}/performance/`, { params: cleanParams(params) })).data,
  setTarget: async (id: number, body: { date: string; target_calls: number; note?: string }) =>
    (await api.post(`/employees/${id}/targets/`, body)).data,
  bulkTarget: async (body: { employee_ids?: number[]; date?: string; target_calls: number; set_default?: boolean }) =>
    (await api.post<{ updated: number }>('/employees/bulk-target/', body)).data,
}

export interface ImportResult {
  total_rows: number
  created: number
  valid: number
  duplicates: { row: number; name: string; phone: string; reason: string }[]
  errors: { row: number; name: string; phone: string; errors: string[] }[]
  dry_run: boolean
  assignment: { assigned: number } | null
}

export const leadsApi = {
  list: list<Lead>('/leads/'),
  get: get<Lead>('/leads/'),
  create: create<Lead>('/leads/'),
  update: update<Lead>('/leads/'),
  remove: remove('/leads/'),
  assignments: async (id: number) => (await api.get<Assignment[]>(`/leads/${id}/assignments/`)).data,
  import: async (form: FormData) => (await api.post<ImportResult>('/leads/import/', form)).data,
  bulkDelete: async (lead_ids: number[]) =>
    (await api.post<{ deleted: number; skipped_with_history: number }>('/leads/bulk-delete/', { lead_ids })).data,
  stats: async (params: Params = {}) =>
    (await api.get<{ total: number; by_status: Record<string, number>; unassigned: number }>('/leads/stats/', { params: cleanParams(params) })).data,
}

export interface AllocationRow {
  employee_id: number
  employee_code: string
  name: string
  target_today: number
  total_leads: number
  open_leads: number
  new_leads: number
  assigned_today: number
  calls_today: number
}

export const assignmentsApi = {
  list: list<Assignment>('/assignments/'),
  summary: async () =>
    (await api.get<{ unassigned: number; unassigned_open: number; assigned: number; employees: AllocationRow[] }>('/assignments/summary/')).data,
  assign: async (body: { lead_ids: number[]; employee_id: number; note?: string }) =>
    (await api.post<{ assigned: number; skipped: number; employee: string }>('/assignments/assign/', body)).data,
  unassign: async (body: { lead_ids: number[]; note?: string }) =>
    (await api.post<{ unassigned: number }>('/assignments/unassign/', body)).data,
  autoDistribute: async (body: Record<string, unknown>) =>
    (await api.post<{ assigned: number; not_assigned: number; distribution: { employee: string; assigned: number }[] }>(
      '/assignments/auto-distribute/', body,
    )).data,
}

export const callsApi = {
  list: list<CallLog>('/calls/'),
  create: create<CallLog>('/calls/'),
  invalidate: async (id: number, reason: string) => (await api.post<CallLog>(`/calls/${id}/invalidate/`, { reason })).data,
  summary: async (params: Params = {}) =>
    (await api.get<{ total: number; by_status: Record<string, number> }>('/calls/summary/', { params: cleanParams(params) })).data,
}

export const followupsApi = {
  list: list<FollowUp>('/followups/'),
  create: create<FollowUp>('/followups/'),
  update: update<FollowUp>('/followups/'),
  complete: async (id: number, outcome: string) => (await api.post<FollowUp>(`/followups/${id}/complete/`, { outcome })).data,
  cancel: async (id: number, outcome: string) => (await api.post<FollowUp>(`/followups/${id}/cancel/`, { outcome })).data,
  counts: async (params: Params = {}) =>
    (await api.get<{ today: number; upcoming: number; overdue: number; completed: number }>('/followups/counts/', { params: cleanParams(params) })).data,
}

export const documentsApi = {
  list: list<CustomerDocument>('/documents/'),
  upload: async (form: FormData) => (await api.post<CustomerDocument>('/documents/', form)).data,
  remove: remove('/documents/'),
  verify: async (id: number, decision: 'APPROVED' | 'REJECTED', remarks: string) =>
    (await api.post<CustomerDocument & { advanced_applications: string[] }>(`/documents/${id}/verify/`, { decision, remarks })).data,
  counts: async (params: Params = {}) => (await api.get<Record<string, number>>('/documents/counts/', { params: cleanParams(params) })).data,
  checklist: async (lead: number) =>
    (await api.get<{ doc_type: string; label: string; status: string; document_id: number | null }[]>('/documents/checklist/', { params: { lead } })).data,
  downloadUrl: (id: number) => `/documents/${id}/download/`,
}

export const banksApi = {
  list: list<Bank>('/banks/'),
  create: create<Bank>('/banks/'),
  update: update<Bank>('/banks/'),
  remove: remove('/banks/'),
}

export const schemesApi = {
  list: list<LoanScheme>('/loan-schemes/'),
  create: create<LoanScheme>('/loan-schemes/'),
  update: update<LoanScheme>('/loan-schemes/'),
  remove: remove('/loan-schemes/'),
  eligible: async (lead: number, amount?: string) =>
    (await api.get<LoanScheme[]>('/loan-schemes/eligible/', { params: cleanParams({ lead, amount }) })).data,
}

export const applicationsApi = {
  list: list<LoanApplication>('/loan-applications/'),
  get: get<LoanApplication>('/loan-applications/'),
  create: create<LoanApplication>('/loan-applications/'),
  update: update<LoanApplication>('/loan-applications/'),
  transition: async ({ id, ...body }: { id: number; to_status: string } & Record<string, unknown>) =>
    (await api.post<LoanApplication>(`/loan-applications/${id}/transition/`, cleanParams(body))).data,
  history: async (id: number) => (await api.get<StatusHistory[]>(`/loan-applications/${id}/history/`)).data,
  counts: async (params: Params = {}) => (await api.get<Record<string, number>>('/loan-applications/counts/', { params: cleanParams(params) })).data,
}

export interface AdminDashboard {
  kpis: Record<string, number>
  daily_calls: DailyCallPoint[]
  employee_performance: { employee_id: number; name: string; code: string; calls: number; interested: number; target: number }[]
  lead_conversion: { stage: string; value: number }[]
  lead_status: { status: string; label: string; count: number }[]
  application_status: { status: string; label: string; count: number }[]
  monthly_disbursement: { month: string; amount: number; count: number }[]
  recent_activity: ActivityLog[]
}

export interface StaffDashboard {
  today: DayStats
  daily_calls: DailyCallPoint[]
  upcoming_followups: FollowUp[]
  recent_calls: CallLog[]
  next_to_call: Pick<Lead, 'id' | 'name' | 'phone' | 'status' | 'loan_type' | 'required_amount' | 'last_called_at'>[]
  applications_by_status: Record<string, number>
  documents_pending: number
  documents_rejected: number
}

export const dashboardApi = {
  admin: async () => (await api.get<AdminDashboard>('/dashboard/admin/')).data,
  staff: async () => (await api.get<StaffDashboard>('/dashboard/staff/')).data,
}

export interface SummaryRow {
  period: string
  calls: number
  interested: number
  not_interested: number
  unreached: number
  talk_time: number
  new_leads: number
  applications: number
  approved: number
  disbursed: number
  disbursed_amount: number
  conversion_pct: number
}

export interface EmployeeReportRow {
  employee_id: number
  code: string
  name: string
  is_active: boolean
  calls: number
  target: number
  achievement_pct: number
  interested: number
  not_interested: number
  conversion_pct: number
  talk_time_min: number
  followups_completed: number
  documents_uploaded: number
  applications: number
  approved: number
  disbursed: number
  disbursed_amount: number
}

export const reportsApi = {
  summary: async (params: Params) =>
    (await api.get<{ period: string; rows: SummaryRow[]; totals: Omit<SummaryRow, 'period'> }>('/reports/summary/', { params: cleanParams(params) })).data,
  employees: async (params: Params) =>
    (await api.get<{ rows: EmployeeReportRow[] }>('/reports/employees/', { params: cleanParams(params) })).data,
  calls: async (params: Params) =>
    (await api.get<{ total: number; by_status: { status: string; label: string; count: number }[] }>('/reports/calls/', { params: cleanParams(params) })).data,
  myPerformance: async (params: Params) =>
    (await api.get<Performance>('/reports/my-performance/', { params: cleanParams(params) })).data,
}

export const activityApi = {
  list: list<ActivityLog>('/activity/'),
}
