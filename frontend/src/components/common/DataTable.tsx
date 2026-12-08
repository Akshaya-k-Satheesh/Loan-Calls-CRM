import type { ReactNode } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { usePortal } from '@/context/PortalContext'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { cn } from '@/lib/utils'
import { EmptyState, ErrorState, ListSkeleton } from './States'

export interface Column<T> {
  key: string
  header: ReactNode
  cell: (row: T) => ReactNode
  className?: string
  headClassName?: string
}

interface Props<T extends { id: number }> {
  columns: Column<T>[]
  rows: T[] | undefined
  loading?: boolean
  error?: unknown
  onRetry?: () => void
  onRowClick?: (row: T) => void
  /** Card renderer used on small screens and in the mobile admin shell. */
  mobileCard: (row: T) => ReactNode
  empty?: ReactNode
  selectable?: boolean
  selected?: Set<number>
  onSelectedChange?: (s: Set<number>) => void
  rowClassName?: (row: T) => string | undefined
}

/** One component, two presentations: a dense table on desktop, tappable cards on phones. */
export function DataTable<T extends { id: number }>({
  columns, rows, loading, error, onRetry, onRowClick, mobileCard, empty, selectable, selected, onSelectedChange, rowClassName,
}: Props<T>) {
  const { mobile: mobileShell } = usePortal()
  const narrow = useMediaQuery('(max-width: 767px)')
  const asCards = mobileShell || narrow

  if (error) return <ErrorState error={error} onRetry={onRetry} />
  if (loading && !rows) return <ListSkeleton />
  if (!rows?.length) return <>{empty ?? <EmptyState title="Nothing here yet" />}</>

  const sel = selected ?? new Set<number>()
  const toggle = (id: number) => {
    const next = new Set(sel)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    onSelectedChange?.(next)
  }
  const allOnPage = rows.every((r) => sel.has(r.id))
  const toggleAll = () => {
    const next = new Set(sel)
    rows.forEach((r) => (allOnPage ? next.delete(r.id) : next.add(r.id)))
    onSelectedChange?.(next)
  }

  if (asCards) {
    return (
      <ul className={cn('divide-y', loading && 'opacity-60')}>
        {rows.map((row) => (
          <li key={row.id} className={cn('flex items-start gap-3 px-4 py-3', onRowClick && 'cursor-pointer active:bg-muted/60', rowClassName?.(row))}
            onClick={() => onRowClick?.(row)}>
            {selectable && (
              <Checkbox className="mt-1" checked={sel.has(row.id)} onClick={(e) => e.stopPropagation()} onCheckedChange={() => toggle(row.id)} aria-label="Select row" />
            )}
            <div className="min-w-0 flex-1">{mobileCard(row)}</div>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div className={cn('overflow-x-auto', loading && 'opacity-60 transition-opacity')}>
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            {selectable && (
              <TableHead className="w-10 pl-4">
                <Checkbox checked={allOnPage} onCheckedChange={toggleAll} aria-label="Select all on page" />
              </TableHead>
            )}
            {columns.map((c) => (
              <TableHead key={c.key} className={cn('h-10 text-xs font-medium tracking-wide text-muted-foreground uppercase first:pl-4', c.headClassName)}>
                {c.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id} data-state={sel.has(row.id) ? 'selected' : undefined}
              className={cn(onRowClick && 'cursor-pointer', rowClassName?.(row))} onClick={() => onRowClick?.(row)}>
              {selectable && (
                <TableCell className="pl-4" onClick={(e) => e.stopPropagation()}>
                  <Checkbox checked={sel.has(row.id)} onCheckedChange={() => toggle(row.id)} aria-label="Select row" />
                </TableCell>
              )}
              {columns.map((c) => (
                <TableCell key={c.key} className={cn('py-2.5 first:pl-4', c.className)}>{c.cell(row)}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
