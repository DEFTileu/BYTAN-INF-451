import type { ButtonHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'

import { Icon } from '@/components/icons/Icon'
import { cn } from '@/lib/cn'

type Variant = 'primary' | 'ink' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg'

const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-white hover:bg-accent-hover',
  ink: 'bg-ink text-ink-fg hover:opacity-90',
  secondary: 'border border-line-strong bg-surface text-fg hover:border-accent-soft',
  ghost: 'bg-transparent text-fg-muted hover:bg-muted hover:text-fg',
  danger: 'border border-danger-line bg-surface text-danger-ink hover:bg-danger-bg',
}
const SIZE: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px] rounded-lg',
  md: 'h-10 px-4 text-sm rounded-[10px]',
  lg: 'h-11 px-4 text-[15px] rounded-xl',
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return (
    <button
      type="button"
      className={cn(
        'press inline-flex cursor-pointer items-center justify-center gap-2 font-medium disabled:cursor-not-allowed disabled:opacity-50',
        VARIANT[variant],
        SIZE[size],
        className,
      )}
      {...rest}
    />
  )
}

/** Square icon-only button. `label` is required: it is the accessible name and the tooltip. */
export function IconButton({
  label,
  size = 44,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; size?: 36 | 40 | 44 }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      style={{ width: size, height: size }}
      className={cn(
        'press inline-flex shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-fg-muted hover:bg-muted hover:text-fg',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}

/**
 * A native `<select>` (system menu, keyboard and screen readers for free) with our own chevron, so
 * the browser's arrow never sits on top of a long label. `className` goes on the wrapper.
 */
export function Select({
  className,
  children,
  ...rest
}: Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'> & { className?: string }) {
  return (
    <span className={cn('relative inline-flex min-w-0 max-w-full', className)}>
      <select
        className="h-10 w-full min-w-0 cursor-pointer appearance-none truncate rounded-[10px] border border-line-strong bg-surface pr-9 pl-3 text-[15px] font-medium text-fg outline-none focus:border-accent disabled:cursor-not-allowed disabled:opacity-50 max-sm:h-11"
        {...rest}
      >
        {children}
      </select>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rotate-90 text-fg-muted"
      >
        <Icon name="chevron" size={16} />
      </span>
    </span>
  )
}

export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-xs text-fg-2',
        className,
      )}
    >
      {children}
    </span>
  )
}

/**
 * Segmented control with a sliding white pill. `role="tablist"` when it switches views,
 * `"radiogroup"` when it picks a value.
 */
export function Segmented<T extends string>({
  items,
  value,
  onChange,
  label,
  role = 'radiogroup',
  height = 36,
  className,
}: {
  items: { id: T; label: ReactNode }[]
  value: T
  onChange: (id: T) => void
  label: string
  role?: 'radiogroup' | 'tablist'
  height?: number
  className?: string
}) {
  const index = Math.max(
    0,
    items.findIndex((i) => i.id === value),
  )
  return (
    <div
      role={role}
      aria-label={label}
      className={cn('relative flex rounded-xl bg-muted p-1', className)}
    >
      <span
        aria-hidden="true"
        className="slide absolute top-1 bottom-1 left-1 rounded-lg bg-surface shadow-[0_1px_2px_rgba(23,20,31,0.08)]"
        style={{
          width: `calc((100% - 8px) / ${items.length})`,
          transform: `translateX(${index * 100}%)`,
        }}
      />
      {items.map((item) => {
        const on = item.id === value
        return (
          <button
            key={item.id}
            type="button"
            role={role === 'tablist' ? 'tab' : 'radio'}
            aria-selected={role === 'tablist' ? on : undefined}
            aria-checked={role === 'radiogroup' ? on : undefined}
            onClick={() => onChange(item.id)}
            style={{ height }}
            className={cn(
              'press relative flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-[13px] font-medium',
              on ? 'text-fg' : 'text-fg-muted hover:text-fg',
            )}
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}
