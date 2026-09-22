import { forwardRef, type InputHTMLAttributes } from 'react'

import { cn } from '@/lib/cn'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  /** Flips the border to the danger token. The error text itself is rendered by `FormField`, not here — colour is never the only signal. */
  invalid?: boolean
}

/**
 * The one text-input primitive. `CoursesPage` hand-rolled an `<input>` before this existed —
 * do not add a second one, extend this.
 */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { invalid, className, ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      className={cn(
        'h-11 w-full rounded-[var(--radius-md)] border bg-[var(--color-surface)] px-3.5 text-base text-[var(--color-fg)]',
        'placeholder:text-[var(--color-fg-subtle)]',
        // Colour-only hover/focus feedback: the focus *ring* is the global :focus-visible outline,
        // which this must not replace — it only warms the border underneath it.
        'transition-colors duration-200 ease-fluid hover:border-[var(--color-fg-subtle)]',
        'disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-[var(--color-border-strong)]',
        invalid ? 'border-[var(--color-danger)]' : 'border-[var(--color-border-strong)]',
        className,
      )}
      {...props}
    />
  )
})
