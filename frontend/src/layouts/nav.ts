import {
  BarChart3, Building2, CalendarClock, FileCheck2, Gauge, Landmark, LayoutDashboard, PhoneCall, Settings, Shuffle,
  Trophy, UserRound, Users, Wallet, type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  label: string
  path: string
  icon: LucideIcon
  group?: string
}

export const ADMIN_NAV: NavItem[] = [
  { label: 'Dashboard', path: '', icon: LayoutDashboard, group: 'Overview' },
  { label: 'Leads', path: '/leads', icon: UserRound, group: 'Sales' },
  { label: 'Lead Distribution', path: '/distribution', icon: Shuffle, group: 'Sales' },
  { label: 'Call Management', path: '/calls', icon: PhoneCall, group: 'Sales' },
  { label: 'Follow-ups', path: '/followups', icon: CalendarClock, group: 'Sales' },
  { label: 'Documents', path: '/documents', icon: FileCheck2, group: 'Loans' },
  { label: 'Loan Applications', path: '/applications', icon: Wallet, group: 'Loans' },
  { label: 'Banks', path: '/banks', icon: Landmark, group: 'Loans' },
  { label: 'Loan Schemes', path: '/schemes', icon: Building2, group: 'Loans' },
  { label: 'Employees', path: '/employees', icon: Users, group: 'Team' },
  { label: 'Reports', path: '/reports', icon: BarChart3, group: 'Team' },
  { label: 'Settings', path: '/settings', icon: Settings, group: 'Team' },
]

export const STAFF_NAV: NavItem[] = [
  { label: 'Dashboard', path: '', icon: Gauge },
  { label: 'My Leads', path: '/leads', icon: UserRound },
  { label: 'My Calls', path: '/calls', icon: PhoneCall },
  { label: 'Follow-ups', path: '/followups', icon: CalendarClock },
  { label: 'Documents', path: '/documents', icon: FileCheck2 },
  { label: 'Loan Applications', path: '/applications', icon: Wallet },
  { label: 'My Performance', path: '/performance', icon: Trophy },
  { label: 'Settings', path: '/settings', icon: Settings },
]

/** Bottom tab bar in the mobile admin app; everything else lives under "More". */
export const MOBILE_TABS = ['', '/leads', '/applications', '/documents']
