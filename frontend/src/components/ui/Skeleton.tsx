import { cn } from '@/lib/cn'

/** Loading placeholder. Shape it like the content that is coming, so nothing shifts on arrival. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'animate-pulse rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)]',
        className,
      )}
      aria-hidden="true"
    />
  )
}
