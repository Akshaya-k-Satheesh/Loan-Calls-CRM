import { Search, SlidersHorizontal, X } from 'lucide-react'
import { Children, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { usePortal } from '@/context/PortalContext'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useDebounce } from '@/hooks/useDebounce'
import { cn } from '@/lib/utils'
import type { Option } from '@/utils/constants'

export function SearchInput({ value, onChange, placeholder = 'Search…', className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  const [text, setText] = useState(value)
  const debounced = useDebounce(text)
  useEffect(() => { setText(value) }, [value])
  useEffect(() => {
    if (debounced !== value) onChange(debounced)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced])
  return (
    <div className={cn('relative w-full sm:w-64', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className="h-9 bg-card pr-8 pl-8" aria-label={placeholder} />
      {text && (
        <button type="button" className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground" onClick={() => setText('')} aria-label="Clear search">
          <X className="size-4" />
        </button>
      )}
    </div>
  )
}

export function FilterSelect({ value, onChange, options, placeholder, allLabel = 'All', className }: {
  value: string; onChange: (v: string) => void; options: Option[]; placeholder: string; allLabel?: string; className?: string
}) {
  return (
    <Select value={value || 'all'} onValueChange={(v) => onChange(v === 'all' ? '' : v)}>
      <SelectTrigger className={cn('h-9! w-full bg-card sm:w-44', className)} aria-label={placeholder}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{allLabel}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/**
 * Filter row. On phones (and in the mobile admin shell) only the first control (search) is shown,
 * with the remaining filters tucked behind a toggle so the list stays visible.
 */
export function Toolbar({ children, className }: { children: React.ReactNode; className?: string }) {
  const { mobile } = usePortal()
  const narrow = useMediaQuery('(max-width: 767px)')
  const [open, setOpen] = useState(false)
  const items = Children.toArray(children).filter(Boolean)
  if (!(mobile || narrow) || items.length <= 1) {
    return <div className={cn('flex flex-col gap-2 border-b p-3 sm:flex-row sm:flex-wrap sm:items-center', className)}>{children}</div>
  }
  const [first, ...rest] = items
  return (
    <div className={cn('space-y-2 border-b p-3', className)}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 [&>*]:w-full">{first}</div>
        <Button variant={open ? 'secondary' : 'outline'} size="icon" className="size-9 shrink-0" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Filters">
          <SlidersHorizontal />
        </Button>
      </div>
      {open && <div className="grid grid-cols-2 gap-2 [&>*]:w-full">{rest}</div>}
    </div>
  )
}

/** Segmented tabs for list buckets (e.g. Today / Upcoming / Overdue). */
export function Segmented<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[] }) {
  return (
    <div className="scroll-thin -mx-1 flex gap-1 overflow-x-auto px-1">
      {items.map((it) => (
        <button key={it.value} type="button" onClick={() => onChange(it.value)}
          className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition',
            value === it.value ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
          {it.label}
          {it.count != null && (
            <span className={cn('rounded-md px-1.5 text-xs tabular', value === it.value ? 'bg-white/20' : 'bg-muted text-foreground')}>{it.count}</span>
          )}
        </button>
      ))}
    </div>
  )
}
