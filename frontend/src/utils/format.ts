import { format, formatDistanceToNowStrict, isToday, isTomorrow, isYesterday, parseISO } from 'date-fns'

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const num = new Intl.NumberFormat('en-IN')

export const toNumber = (v: string | number | null | undefined) => (v == null || v === '' ? 0 : Number(v))

export function money(v: string | number | null | undefined) {
  if (v == null || v === '') return '—'
  return inr.format(toNumber(v))
}

/** Compact Indian notation: ₹4.5L, ₹1.2Cr */
export function moneyShort(v: string | number | null | undefined) {
  const n = toNumber(v)
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(n >= 1e8 ? 0 : 1)}Cr`
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(n >= 1e6 ? 0 : 1)}L`
  if (n >= 1e3) return `₹${(n / 1e3).toFixed(0)}K`
  return `₹${n}`
}

export const number = (v: number | string | null | undefined) => num.format(toNumber(v))

const d = (v: string | Date) => (typeof v === 'string' ? parseISO(v) : v)

export function date(v: string | null | undefined) {
  return v ? format(d(v), 'd MMM yyyy') : '—'
}

export function dateTime(v: string | null | undefined) {
  return v ? format(d(v), 'd MMM yyyy, h:mm a') : '—'
}

/** "Today, 3:30 PM" / "Tomorrow, 10:00 AM" / "12 Mar, 4:15 PM" */
export function smartDateTime(v: string | null | undefined) {
  if (!v) return '—'
  const x = d(v)
  const t = format(x, 'h:mm a')
  if (isToday(x)) return `Today, ${t}`
  if (isTomorrow(x)) return `Tomorrow, ${t}`
  if (isYesterday(x)) return `Yesterday, ${t}`
  return format(x, 'd MMM, h:mm a')
}

export function relative(v: string | null | undefined) {
  return v ? `${formatDistanceToNowStrict(d(v))} ago` : '—'
}

export function duration(seconds: number) {
  if (!seconds) return '—'
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return m ? `${m}m ${s.toString().padStart(2, '0')}s` : `${s}s`
}

export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')

/** yyyy-MM-dd in local time */
export const isoDate = (x: Date = new Date()) => format(x, 'yyyy-MM-dd')

/** value for <input type="datetime-local"> */
export const localInput = (x: Date) => format(x, "yyyy-MM-dd'T'HH:mm")
