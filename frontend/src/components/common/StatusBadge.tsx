import { cn } from '@/lib/utils'
import type { Option, Tone } from '@/utils/constants'

const TONES: Record<Tone, string> = {
  neutral: 'bg-zinc-100 text-zinc-600 ring-zinc-200',
  slate: 'bg-slate-100 text-slate-700 ring-slate-200',
  blue: 'bg-blue-50 text-blue-700 ring-blue-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-rose-50 text-rose-700 ring-rose-200',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200',
  teal: 'bg-teal-50 text-teal-700 ring-teal-200',
}
const DOTS: Record<Tone, string> = {
  neutral: 'bg-zinc-400', slate: 'bg-slate-500', blue: 'bg-blue-500', green: 'bg-emerald-500',
  amber: 'bg-amber-500', red: 'bg-rose-500', violet: 'bg-violet-500', teal: 'bg-teal-500',
}

export function Pill({ tone = 'neutral', children, className, dot = true }: { tone?: Tone; children: React.ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn('inline-flex h-5.5 items-center gap-1.5 rounded-full px-2 text-xs font-medium whitespace-nowrap ring-1 ring-inset', TONES[tone], className)}>
      {dot && <span className={cn('size-1.5 rounded-full', DOTS[tone])} />}
      {children}
    </span>
  )
}

export function StatusBadge({ options, value, className }: { options: Record<string, Option>; value: string | null | undefined; className?: string }) {
  if (!value) return <span className="text-muted-foreground">—</span>
  const o = options[value]
  return <Pill tone={o?.tone ?? 'neutral'} className={className}>{o?.label ?? value}</Pill>
}
