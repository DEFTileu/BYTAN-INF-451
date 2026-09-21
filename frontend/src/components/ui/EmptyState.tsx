import type { ReactNode } from 'react'

/**
 * An empty result.
 *
 * Always says *why* it is empty and what to do next. A bare "No data" leaves the student unsure
 * whether the app is broken, the filter is wrong, or there is genuinely nothing.
 */
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-strong)] p-8 text-center">
      <p className="font-medium text-[var(--color-fg)]">{title}</p>
      <p className="mx-auto mt-1 max-w-prose text-sm text-[var(--color-fg-muted)]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}
