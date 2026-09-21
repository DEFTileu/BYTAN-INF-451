import { Loader2 } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'

import { cn } from '@/lib/cn'

type Variant = 'primary' | 'secondary' | 'ghost'
type Size = 'sm' | 'md'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  /**
   * A request is in flight for the action this button performs. Disables the button, sets
   * `aria-busy`, and shows a spinner before the label — the label text itself must change at
   * the call site (e.g. "Create account" → "Creating account…") so the disabled reason is in
   * text, not only implied by the spinner.
   */
  isLoading?: boolean
}

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-[var(--color-primary)] text-[var(--color-primary-fg)] hover:opacity-90',
  secondary:
    'bg-[var(--color-surface)] text-[var(--color-fg)] border border-[var(--color-border-strong)] hover:bg-[var(--color-surface-muted)]',
  ghost: 'text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-muted)]',
}

const SIZES: Record<Size, string> = {
  // 44px minimum touch target on md — docs/design-system.md, mobile.
  sm: 'h-8 px-3 text-sm',
  md: 'h-11 px-4 text-base',
}

export function Button({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  className,
  type = 'button',
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-[var(--radius-sm)] font-medium',
        'transition-opacity duration-150',
        'disabled:cursor-not-allowed disabled:opacity-50',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      {isLoading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
      {children}
    </button>
  )
}
