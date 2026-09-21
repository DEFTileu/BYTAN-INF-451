import { AlertTriangle, CircleCheck, Info, OctagonAlert } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'

type Tone = 'info' | 'success' | 'warning' | 'danger'

const TONES: Record<Tone, { className: string; Icon: typeof Info; label: string }> = {
  info: {
    className: 'bg-[var(--color-info-bg)] text-[var(--color-info)]',
    Icon: Info,
    label: 'Note',
  },
  success: {
    className: 'bg-[var(--color-success-bg)] text-[var(--color-success)]',
    Icon: CircleCheck,
    label: 'Success',
  },
  warning: {
    className: 'bg-[var(--color-warning-bg)] text-[var(--color-warning)]',
    Icon: AlertTriangle,
    label: 'Warning',
  },
  danger: {
    className: 'bg-[var(--color-danger-bg)] text-[var(--color-danger)]',
    Icon: OctagonAlert,
    label: 'Problem',
  },
}

/**
 * An inline message.
 *
 * The icon and the visually-hidden label carry the meaning alongside the colour, so the message
 * survives a greyscale screen and a screen reader.
 */
export function Alert({
  tone = 'info',
  title,
  children,
  action,
}: {
  tone?: Tone
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  const { className, Icon, label } = TONES[tone]

  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('flex gap-3 rounded-[var(--radius-md)] p-3', className)}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <span className="sr-only">{label}: </span>
        <p className="font-medium">{title}</p>
        {children ? <div className="mt-1 text-sm opacity-90">{children}</div> : null}
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </div>
  )
}
