import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'

/** A real `<label>`, never a placeholder standing in for one. */
export function Label({
  htmlFor,
  children,
  className,
}: {
  htmlFor: string
  children: ReactNode
  className?: string
}) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn('text-sm font-medium text-[var(--color-fg)]', className)}
    >
      {children}
    </label>
  )
}
