import type { LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'

type Accent = 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'teal' | 'slate'
const ACCENTS: Record<Accent, string> = {
  blue: 'bg-blue-50 text-blue-600',
  green: 'bg-emerald-50 text-emerald-600',
  amber: 'bg-amber-50 text-amber-600',
  red: 'bg-rose-50 text-rose-600',
  violet: 'bg-violet-50 text-violet-600',
  teal: 'bg-teal-50 text-teal-600',
  slate: 'bg-slate-100 text-slate-600',
}

interface Props {
  label: string
  value: React.ReactNode
  icon: LucideIcon
  accent?: Accent
  hint?: React.ReactNode
  to?: string
  loading?: boolean
}

export function KpiCard({ label, value, icon: Icon, accent = 'blue', hint, to, loading }: Props) {
  const body = (
    <div className={cn('group flex h-full flex-col gap-3 rounded-xl border bg-card p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition', to && 'hover:border-primary/30 hover:shadow-md')}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-muted-foreground">{label}</span>
        <span className={cn('grid size-8 place-items-center rounded-lg', ACCENTS[accent])}>
          <Icon className="size-4" />
        </span>
      </div>
      {loading ? (
        <Skeleton className="h-7 w-20" />
      ) : (
        <div className="text-2xl font-semibold tracking-tight text-foreground tabular">{value}</div>
      )}
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </div>
  )
  return to ? <Link to={to} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl">{body}</Link> : body
}
