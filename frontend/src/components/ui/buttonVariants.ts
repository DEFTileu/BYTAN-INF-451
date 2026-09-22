import { cn } from '@/lib/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost'
export type ButtonSize = 'sm' | 'md'

export const BUTTON_VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--color-primary)] text-[var(--color-primary-fg)] shadow-[var(--shadow-sm)] hover:opacity-90',
  secondary:
    'bg-[var(--color-surface)] text-[var(--color-fg)] border border-[var(--color-border-strong)] hover:bg-[var(--color-surface-muted)]',
  ghost: 'text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-muted)]',
}

export const BUTTON_SIZE_CLASSES: Record<ButtonSize, string> = {
  // 44px minimum touch target on md — docs/design-system.md, mobile.
  sm: 'h-8 px-3 text-sm',
  md: 'h-11 px-4 text-base',
}

/**
 * The class string `Button` renders with, exposed so a *navigation* action that must be a real
 * `<a>`/`<Link>` (accessibility floor: "`<a>` for navigation, `<button>` for actions") can look
 * identical to a `Button` without a second, parallel button component. Used by `AppLayout`'s
 * logged-out header CTAs ("Log in" / "Get started" — docs/design/auth-register-login.md §6.1),
 * which navigate rather than act.
 *
 * Kept out of `Button.tsx` itself so that file only exports the component (React Fast Refresh
 * warns otherwise).
 */
export function buttonClassName({
  variant = 'primary',
  size = 'md',
  className,
}: {
  variant?: ButtonVariant
  size?: ButtonSize
  className?: string
} = {}): string {
  return cn(
    'inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] font-medium',
    // Press physics: the button takes the click before the request does. Transform and opacity
    // only — neither triggers layout, so this stays on the compositor.
    'transition-[opacity,transform] duration-200 ease-fluid active:scale-[0.99]',
    'disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100',
    BUTTON_VARIANT_CLASSES[variant],
    BUTTON_SIZE_CLASSES[size],
    className,
  )
}
