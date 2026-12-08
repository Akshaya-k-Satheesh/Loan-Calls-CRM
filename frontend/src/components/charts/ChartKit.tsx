import type { ReactNode } from 'react'
import { ResponsiveContainer } from 'recharts'

/** Validated categorical order (adjacent CVD ΔE ≥ 12.6). Assigned in fixed order, never cycled. */
export const SERIES = ['#257de0', '#f47230', '#00b894'] as const
/** Ordinal blue ramp (light→dark), lightest step ≥ 2:1 on white. */
export const ORDINAL_BLUE = ['#84b9f3', '#519ced', '#338ced', '#257de0', '#2370cd', '#1b64be', '#1757ac', '#0f4a96', '#0e3d7e']
export const GRID = '#e8ebf0'
export const AXIS = { fontSize: 11, fill: '#6b7280' }

export function ChartBox({ height = 260, children }: { height?: number; children: ReactNode }) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">{children as React.ReactElement}</ResponsiveContainer>
    </div>
  )
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  )
}

interface TipPayload { name?: string; value?: number | string; color?: string; dataKey?: string | number; payload?: Record<string, unknown> }

/** Shared tooltip: values in text ink, a colored key beside each. */
export function ChartTooltip({ active, payload, label, format }: {
  active?: boolean; payload?: TipPayload[]; label?: ReactNode; format?: (v: number, key?: string) => string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="min-w-36 rounded-lg border bg-popover px-3 py-2 text-xs shadow-lg">
      {label != null && <div className="mb-1 font-medium text-foreground">{label}</div>}
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center justify-between gap-4 py-0.5">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <span className="size-2 rounded-[2px]" style={{ background: p.color }} />
            {p.name}
          </span>
          <span className="font-medium text-foreground tabular">{format ? format(Number(p.value), String(p.dataKey)) : p.value}</span>
        </div>
      ))}
    </div>
  )
}
