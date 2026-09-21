import { cn } from '@/lib/cn'

/**
 * Loading placeholder.
 *
 * Shape it like the content that is coming: a skeleton that matches the final layout means no
 * layout shift when data arrives. A spinner on a blank page tells the user nothing about what to
 * expect.
 */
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
