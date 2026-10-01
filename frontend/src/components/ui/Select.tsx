import { ChevronDown } from 'lucide-react'
import { forwardRef, type SelectHTMLAttributes } from 'react'

import { cn } from '@/lib/cn'

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  /** Flips the border to the danger token. The message itself is rendered by `FormField`, not here — colour is never the only signal. */
  invalid?: boolean
}

/**
 * The one single-choice primitive, a real `<select>`: it carries a form *value*, so `Menu`
 * (`role="menu"`, for actions) is the wrong control. Sized and tokenised like `Input` so a select
 * and a text field line up on the same row.
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { invalid, className, children, ...props },
  ref,
) {
  return (
    <div className="relative">
      <select
        ref={ref}
        className={cn(
          'h-11 w-full appearance-none rounded-[var(--radius-md)] border bg-[var(--color-surface)] pl-3.5 pr-9 text-base text-[var(--color-fg)]',
          'transition-colors duration-200 ease-fluid hover:border-[var(--color-fg-subtle)]',
          'disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-[var(--color-border-strong)]',
          invalid ? 'border-[var(--color-danger)]' : 'border-[var(--color-border-strong)]',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[var(--color-fg-subtle)]"
        aria-hidden="true"
      />
    </div>
  )
})
