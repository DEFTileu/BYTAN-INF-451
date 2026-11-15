import type { ReactNode } from 'react'

import { Icon, type IconName } from '@/components/icons/Icon'
import { cn } from '@/lib/cn'

import { TONE_TEXT, type PlanTone } from './tone'

/** Icon plus words in a tone: how a status is shown, so colour is never the only signal. */
export function StatusLine({
  icon,
  tone,
  children,
  className,
}: {
  icon: IconName
  tone: PlanTone
  children: ReactNode
  className?: string
}) {
  return (
    <span className={cn('inline-flex items-start gap-1.5 text-[13px]', TONE_TEXT[tone], className)}>
      <Icon name={icon} size={14} className="mt-[3px]" />
      <span className="min-w-0">{children}</span>
    </span>
  )
}
