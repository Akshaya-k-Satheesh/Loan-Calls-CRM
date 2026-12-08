import { cn } from '@/lib/utils'
import { initials } from '@/utils/format'

const COLORS = ['bg-blue-100 text-blue-700', 'bg-emerald-100 text-emerald-700', 'bg-amber-100 text-amber-800', 'bg-violet-100 text-violet-700', 'bg-rose-100 text-rose-700', 'bg-teal-100 text-teal-700']

export function NameAvatar({ name, className }: { name: string; className?: string }) {
  const idx = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length
  return (
    <span className={cn('grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold', COLORS[idx], className)} aria-hidden>
      {initials(name) || '?'}
    </span>
  )
}
