import type { HTMLAttributes, ReactNode } from 'react'

import { cn } from '@/lib/cn'

/** A surface. Not every group of text needs one — see docs/design-system.md, "What to reject". */
export function Card({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-[var(--radius-md)] border border-[var(--color-border)]',
        'bg-[var(--color-surface)] p-4 shadow-[var(--shadow-sm)]',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export function CardTitle({ children }: { children: ReactNode }) {
  return <h3 className="text-lg font-semibold text-[var(--color-fg)]">{children}</h3>
}
