import { zodResolver } from '@hookform/resolvers/zod'
import { Smartphone } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { FormField } from '@/components/common/FormField'
import { PageHeader, Panel } from '@/components/common/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/context/AuthContext'
import { useApiMutation } from '@/hooks/useApiMutation'
import { API_URL, fieldErrors } from '@/services/api'
import { authApi } from '@/services/endpoints'

const pwSchema = z.object({
  current_password: z.string().min(1, 'Enter your current password'),
  new_password: z.string().min(8, 'At least 8 characters').regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number'),
  confirm: z.string(),
}).refine((v) => v.new_password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' })
type PwValues = z.infer<typeof pwSchema>

const profileSchema = z.object({ full_name: z.string().trim().min(2, 'Enter your name'), phone: z.string().optional() })
type ProfileValues = z.infer<typeof profileSchema>

export default function SettingsPage() {
  const { user, isAdmin, refreshUser } = useAuth()
  const pw = useForm<PwValues>({ resolver: zodResolver(pwSchema) })
  const profile = useForm<ProfileValues>({ resolver: zodResolver(profileSchema), values: { full_name: user?.full_name ?? '', phone: user?.phone ?? '' } })

  const changePw = useApiMutation((v: PwValues) => authApi.changePassword({ current_password: v.current_password, new_password: v.new_password }), {
    success: 'Password updated', onSuccess: () => { pw.reset(); refreshUser() },
    onError: (e) => { Object.entries(fieldErrors(e)).forEach(([k, m]) => pw.setError(k as keyof PwValues, { message: m })) },
  })
  const saveProfile = useApiMutation((v: ProfileValues) => authApi.updateMe(v), { success: 'Profile saved', onSuccess: () => refreshUser() })

  return (
    <div className="space-y-5">
      <PageHeader title="Settings" description="Your profile and password." />
      {user?.must_change_password && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your password was set by an administrator. Please choose a new one.</div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Profile">
          <form className="space-y-4" onSubmit={profile.handleSubmit((v) => saveProfile.mutate(v))}>
            <FormField label="Email" htmlFor="em"><Input id="em" value={user?.email ?? ''} disabled /></FormField>
            <FormField label="Full name" htmlFor="fn" error={profile.formState.errors.full_name?.message}><Input id="fn" {...profile.register('full_name')} /></FormField>
            <FormField label="Phone" htmlFor="ph"><Input id="ph" {...profile.register('phone')} /></FormField>
            <div className="text-sm text-muted-foreground">Role: {isAdmin ? 'Administrator' : `Staff · ${user?.employee_code} · daily target ${user?.daily_target} calls`}</div>
            <Button type="submit" disabled={saveProfile.isPending}>Save profile</Button>
          </form>
        </Panel>
        <Panel title="Change password">
          <form className="space-y-4" onSubmit={pw.handleSubmit((v) => changePw.mutate(v))} noValidate>
            <FormField label="Current password" htmlFor="cp" error={pw.formState.errors.current_password?.message}>
              <Input id="cp" type="password" autoComplete="current-password" {...pw.register('current_password')} />
            </FormField>
            <FormField label="New password" htmlFor="np" error={pw.formState.errors.new_password?.message}>
              <Input id="np" type="password" autoComplete="new-password" {...pw.register('new_password')} />
            </FormField>
            <FormField label="Confirm new password" htmlFor="cf" error={pw.formState.errors.confirm?.message}>
              <Input id="cf" type="password" autoComplete="new-password" {...pw.register('confirm')} />
            </FormField>
            <Button type="submit" disabled={changePw.isPending}>Update password</Button>
          </form>
        </Panel>
        {isAdmin && (
          <Panel title="System">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Default daily target</dt><dd>100 calls / employee (editable per employee)</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">API documentation</dt><dd><a className="text-primary hover:underline" href={`${API_URL}/api/docs/`} target="_blank" rel="noreferrer">Swagger UI</a></dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Mobile admin</dt><dd><Link className="inline-flex items-center gap-1 text-primary hover:underline" to="/admin-mobile"><Smartphone className="size-3.5" />/admin-mobile</Link></dd></div>
            </dl>
          </Panel>
        )}
      </div>
    </div>
  )
}
