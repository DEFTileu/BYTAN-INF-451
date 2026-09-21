import { Eye, EyeOff } from 'lucide-react'
import { forwardRef, useState, type InputHTMLAttributes } from 'react'

import { cn } from '@/lib/cn'
import { Input } from '@/components/ui/Input'

export interface PasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  invalid?: boolean
}

/**
 * A password field with a show/hide toggle.
 *
 * The toggle is local, per-field state — it never moves focus, never submits the form, and
 * resets on unmount.
 */
export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput({ invalid, className, disabled, ...props }, ref) {
    const [revealed, setRevealed] = useState(false)

    return (
      <div className="relative">
        <Input
          ref={ref}
          invalid={invalid}
          disabled={disabled}
          type={revealed ? 'text' : 'password'}
          className={cn('pr-11', className)}
          {...props}
        />
        <button
          type="button"
          onClick={() => setRevealed((value) => !value)}
          aria-label={revealed ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[var(--color-fg-muted)] hover:text-[var(--color-fg)]"
        >
          {revealed ? (
            <EyeOff className="size-4" aria-hidden="true" />
          ) : (
            <Eye className="size-4" aria-hidden="true" />
          )}
        </button>
      </div>
    )
  },
)
