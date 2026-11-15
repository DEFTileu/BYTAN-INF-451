import type { ReactNode } from 'react'

import { Icon, type IconName } from '@/components/icons/Icon'
import { cn } from '@/lib/cn'

import { TONE_BOX, type PlanTone } from './tone'

/** A boxed message: icon, words and a fill. `alert` makes it announce itself when it appears. */
export function Notice({
  tone,
  icon = 'alert',
  alert = false,
  children,
  className,
}: {
  tone: PlanTone
  icon?: IconName
  alert?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <div
      role={alert ? 'alert' : undefined}
      className={cn(
        'flex items-start gap-2 rounded-xl px-3 py-2 text-[13px]',
        TONE_BOX[tone],
        className,
      )}
    >
      <Icon name={icon} size={16} className="mt-0.5" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
