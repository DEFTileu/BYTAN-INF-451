import type { ButtonHTMLAttributes } from 'react'

import { cn } from '@/lib/cn'

/**
 * An on/off setting that applies as soon as it is flipped. The state is `aria-checked` and the
 * thumb's position, never colour alone; the label is supplied by the caller (`aria-labelledby`).
 */
export function Switch({
  checked,
  className,
  ...props
}: { checked: boolean } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'role' | 'aria-checked'>) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-[var(--color-border)] transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-60',
        checked ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-surface-muted)]',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          'block size-4 rounded-full bg-white shadow-[var(--shadow-sm)] transition-transform',
          checked ? 'translate-x-6' : 'translate-x-1',
        )}
      />
    </button>
  )
}
