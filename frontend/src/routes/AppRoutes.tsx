import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { PageSkeleton } from '@/components/common/States'
import { PortalProvider, type PortalKind } from '@/context/PortalContext'
import { AppShell } from '@/layouts/AppShell'
import { MobileAdminLayout } from '@/layouts/MobileAdminLayout'
import { ADMIN_NAV, STAFF_NAV } from '@/layouts/nav'
import LoginPage from '@/pages/auth/LoginPage'
import { FullPageLoader, RedirectHome, RequireRole } from './guards'

const AdminDashboard = lazy(() => import('@/pages/admin/DashboardPage'))
const DistributionPage = lazy(() => import('@/pages/admin/DistributionPage'))
const EmployeesPage = lazy(() => import('@/pages/admin/EmployeesPage'))
const EmployeeDetailPage = lazy(() => import('@/pages/admin/EmployeeDetailPage'))
const BanksPage = lazy(() => import('@/pages/admin/BanksPage'))
const SchemesPage = lazy(() => import('@/pages/admin/SchemesPage'))
const ReportsPage = lazy(() => import('@/pages/admin/ReportsPage'))
const LeadsPage = lazy(() => import('@/pages/shared/LeadsPage'))
const LeadDetailPage = lazy(() => import('@/pages/shared/LeadDetailPage'))
const CallsPage = lazy(() => import('@/pages/shared/CallsPage'))
const FollowUpsPage = lazy(() => import('@/pages/shared/FollowUpsPage'))
const DocumentsPage = lazy(() => import('@/pages/shared/DocumentsPage'))
const ApplicationsPage = lazy(() => import('@/pages/shared/ApplicationsPage'))
const ApplicationDetailPage = lazy(() => import('@/pages/shared/ApplicationDetailPage'))
const SettingsPage = lazy(() => import('@/pages/shared/SettingsPage'))
const StaffDashboard = lazy(() => import('@/pages/staff/StaffDashboardPage'))
const PerformancePage = lazy(() => import('@/pages/staff/PerformancePage'))

const page = (el: ReactNode) => <Suspense fallback={<PageSkeleton />}>{el}</Suspense>

function adminRoutes() {
  return (
    <>
      <Route index element={page(<AdminDashboard />)} />
      <Route path="leads" element={page(<LeadsPage />)} />
      <Route path="leads/:id" element={page(<LeadDetailPage />)} />
      <Route path="distribution" element={page(<DistributionPage />)} />
      <Route path="employees" element={page(<EmployeesPage />)} />
      <Route path="employees/:id" element={page(<EmployeeDetailPage />)} />
      <Route path="calls" element={page(<CallsPage />)} />
      <Route path="followups" element={page(<FollowUpsPage />)} />
      <Route path="documents" element={page(<DocumentsPage />)} />
      <Route path="banks" element={page(<BanksPage />)} />
      <Route path="schemes" element={page(<SchemesPage />)} />
      <Route path="applications" element={page(<ApplicationsPage />)} />
      <Route path="applications/:id" element={page(<ApplicationDetailPage />)} />
      <Route path="reports" element={page(<ReportsPage />)} />
      <Route path="settings" element={page(<SettingsPage />)} />
      <Route path="*" element={<Navigate to="." replace />} />
    </>
  )
}

const withPortal = (kind: PortalKind, el: ReactNode) => <PortalProvider kind={kind}>{el}</PortalProvider>

export function AppRoutes() {
  return (
    <Suspense fallback={<FullPageLoader />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<RedirectHome />} />

        <Route element={<RequireRole role="ADMIN" />}>
          <Route path="/admin" element={withPortal('admin', <AppShell items={ADMIN_NAV} title="Admin Portal" />)}>
            {adminRoutes()}
          </Route>
          <Route path="/admin-mobile" element={withPortal('admin-mobile', <MobileAdminLayout />)}>
            {adminRoutes()}
          </Route>
        </Route>

        <Route element={<RequireRole role="STAFF" />}>
          <Route path="/staff" element={withPortal('staff', <AppShell items={STAFF_NAV} title="Call Centre" />)}>
            <Route index element={page(<StaffDashboard />)} />
            <Route path="leads" element={page(<LeadsPage />)} />
            <Route path="leads/:id" element={page(<LeadDetailPage />)} />
            <Route path="calls" element={page(<CallsPage />)} />
            <Route path="followups" element={page(<FollowUpsPage />)} />
            <Route path="documents" element={page(<DocumentsPage />)} />
            <Route path="applications" element={page(<ApplicationsPage />)} />
            <Route path="applications/:id" element={page(<ApplicationDetailPage />)} />
            <Route path="performance" element={page(<PerformancePage />)} />
            <Route path="settings" element={page(<SettingsPage />)} />
            <Route path="*" element={<Navigate to="." replace />} />
          </Route>
        </Route>

        <Route path="*" element={<RedirectHome />} />
      </Routes>
    </Suspense>
  )
}
