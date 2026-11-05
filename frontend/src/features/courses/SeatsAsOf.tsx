import { scheduleCopy } from '@/features/schedule/scheduleCopy'

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
}

/** "Seats as of 14:05" — says when the counts were fetched, never that they are live. */
export function SeatsAsOf({
  at,
  className,
  language = 'en',
}: {
  at?: string | null
  className?: string
  language?: string
}) {
  if (!at || Number.isNaN(Date.parse(at))) return null
  const [before, after] = scheduleCopy(language).seatsAsOf
  return (
    <p className={className ?? 'text-xs text-[var(--color-fg-muted)]'}>
      {before}
      <time dateTime={at}>{clock(at)}</time>
      {after}
    </p>
  )
}
