function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
}

/** "Seats as of 14:05" — says when the counts were fetched, never that they are live. */
export function SeatsAsOf({ at, className }: { at?: string | null; className?: string }) {
  if (!at || Number.isNaN(Date.parse(at))) return null
  return (
    <p className={className ?? 'text-xs text-[var(--color-fg-muted)]'}>
      Seats as of <time dateTime={at}>{clock(at)}</time>
    </p>
  )
}
