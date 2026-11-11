import type { ReactNode } from 'react'

import { Icon, type IconName } from '@/components/icons/Icon'

export function Placeholder({
  icon,
  title,
  body,
  children,
}: {
  icon: IconName
  title: string
  body: string
  children?: ReactNode
}) {
  return (
    <div className="anim-fade flex min-h-[320px] flex-1 flex-col items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-line-strong p-6 text-center">
      <Icon name={icon} size={24} className="text-fg-faint" />
      <b className="font-semibold">{title}</b>
      <span className="max-w-[260px] text-[13px] text-fg-muted">{body}</span>
      {children}
    </div>
  )
}
