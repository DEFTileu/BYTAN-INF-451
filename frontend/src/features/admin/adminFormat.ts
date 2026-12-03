import type { AdminUser, Language } from '@/api/types'

export const fullName = (u: AdminUser) => [u.first_name, u.last_name].filter(Boolean).join(' ')
export const displayName = (u: AdminUser) => fullName(u) || u.email

export function initials(u: AdminUser) {
  const name = fullName(u)
  if (!name) return u.email.slice(0, 2).toUpperCase()
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

const TONES = [
  'bg-c1-bg text-c1-ink',
  'bg-c2-bg text-c2-ink',
  'bg-c3-bg text-c3-ink',
  'bg-c4-bg text-c4-ink',
  'bg-c5-bg text-c5-ink',
]
/** The same account keeps the same avatar colour on every screen. */
export function tone(id: string) {
  let sum = 0
  for (const ch of id) sum = (sum + ch.charCodeAt(0)) % 9973
  return TONES[sum % TONES.length]
}

const DAY = 86_400_000

export type Bucket = 'today' | 'week' | 'month' | 'older' | 'never'

export function bucket(iso: string | null, now: Date): Bucket {
  if (!iso) return 'never'
  const at = new Date(iso)
  if (at.toDateString() === now.toDateString()) return 'today'
  const age = now.getTime() - at.getTime()
  if (age < 7 * DAY) return 'week'
  if (age < 30 * DAY) return 'month'
  return 'older'
}

export const activeThisWeek = (iso: string | null, now: Date) =>
  !!iso && now.getTime() - new Date(iso).getTime() < 7 * DAY

/** "4 minutes ago", "yesterday", "3 days ago" in the reader's language. */
export function ago(iso: string, language: Language, now: Date) {
  const seconds = Math.round((new Date(iso).getTime() - now.getTime()) / 1000)
  const rtf = new Intl.RelativeTimeFormat(language, { numeric: 'auto' })
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['second', 60],
    ['minute', 60],
    ['hour', 24],
    ['day', 30],
    ['month', 12],
  ]
  let value = seconds
  for (const [unit, size] of steps) {
    if (Math.abs(value) < size) return rtf.format(unit === 'second' ? 0 : value, unit)
    value = Math.round(value / size)
  }
  return rtf.format(value, 'year')
}

export const dayLabel = (iso: string, language: Language) => {
  const at = new Date(iso)
  const year = at.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
  return at.toLocaleDateString(language, { day: 'numeric', month: 'long', year })
}

export const clock = (iso: string, language: Language) =>
  new Date(iso).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' })
