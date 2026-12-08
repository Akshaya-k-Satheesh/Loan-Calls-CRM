import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff, LogIn, ShieldCheck, Smartphone, UsersRound } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { FormField } from '@/components/common/FormField'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/context/AuthContext'
import { Brand } from '@/layouts/Brand'
import { homeFor } from '@/routes/guards'
import { errorMessage } from '@/services/api'

const schema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
})
type Values = z.infer<typeof schema>

const DEMO = [
  { label: 'Admin', email: 'admin@demo.com', password: 'Admin@12345', icon: ShieldCheck },
  { label: 'Staff', email: 'staff@demo.com', password: 'Staff@12345', icon: UsersRound },
]
const showDemo = import.meta.env.VITE_SHOW_DEMO_LOGINS !== 'false'

export default function LoginPage() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from
  const [show, setShow] = useState(false)
  const [mobileAdmin, setMobileAdmin] = useState(false)
  const { register, handleSubmit, setValue, formState: { errors, isSubmitting } } = useForm<Values>({ resolver: zodResolver(schema) })

  if (user) return <Navigate to={homeFor(user.role)} replace />

  const onSubmit = async (v: Values) => {
    try {
      const u = await login(v.email, v.password)
      toast.success(`Welcome back, ${u.full_name.split(' ')[0]}`)
      let dest = from && from.startsWith(u.role === 'ADMIN' ? '/admin' : '/staff') ? from : homeFor(u.role)
      if (u.role === 'ADMIN' && mobileAdmin) dest = '/admin-mobile'
      navigate(dest, { replace: true })
    } catch (e) {
      toast.error(errorMessage(e, 'Sign in failed'))
    }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-sidebar p-12 text-white lg:flex lg:flex-col">
        <Brand sub="Loan Sales & Call Centre CRM" />
        <div className="my-auto max-w-md">
          <h1 className="text-4xl leading-tight font-semibold tracking-tight">From first call to disbursement, in one place.</h1>
          <p className="mt-4 text-[15px] text-white/65">
            Distribute leads every morning, track 100-call targets live, verify KYC documents and follow every loan
            application through to the bank.
          </p>
          <dl className="mt-10 grid grid-cols-3 gap-4 text-sm">
            {[['Leads', 'Assign & import'], ['Calls', 'Targets & outcomes'], ['Loans', 'Bank pipeline']].map(([a, b]) => (
              <div key={a} className="rounded-xl border border-white/10 bg-white/5 p-3">
                <dt className="font-semibold">{a}</dt>
                <dd className="mt-0.5 text-xs text-white/55">{b}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="pointer-events-none absolute -right-24 -bottom-24 size-96 rounded-full bg-blue-500/20 blur-3xl" />
      </aside>

      <main className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <Brand className="mb-8 lg:hidden" sub="Loan Sales & Call Centre CRM" />
          <h2 className="text-2xl font-semibold tracking-tight">Sign in</h2>
          <p className="mt-1 text-sm text-muted-foreground">Admins and call-centre staff use the same login.</p>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
            <FormField label="Email" htmlFor="email" error={errors.email?.message}>
              <Input id="email" type="email" autoComplete="username" className="h-10" aria-invalid={!!errors.email} {...register('email')} />
            </FormField>
            <FormField label="Password" htmlFor="password" error={errors.password?.message}>
              <div className="relative">
                <Input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" className="h-10 pr-10" aria-invalid={!!errors.password} {...register('password')} />
                <button type="button" onClick={() => setShow((s) => !s)} className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground" aria-label={show ? 'Hide password' : 'Show password'}>
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </FormField>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <input type="checkbox" className="size-4 accent-primary" checked={mobileAdmin} onChange={(e) => setMobileAdmin(e.target.checked)} />
              <Smartphone className="size-3.5" /> Open the mobile admin app (admins)
            </label>
            <Button type="submit" className="h-10 w-full" disabled={isSubmitting}>
              <LogIn /> {isSubmitting ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          {showDemo && (
            <div className="mt-8 rounded-xl border border-dashed p-4">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Demo accounts</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {DEMO.map((d) => (
                  <button key={d.label} type="button"
                    onClick={() => {
                      setValue('email', d.email, { shouldValidate: true })
                      setValue('password', d.password, { shouldValidate: true })
                    }}
                    className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-left text-sm hover:border-primary/40 hover:bg-accent">
                    <d.icon className="size-4 text-primary" />
                    <span>
                      <span className="block font-medium">{d.label}</span>
                      <span className="block text-[11px] text-muted-foreground">{d.email}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
