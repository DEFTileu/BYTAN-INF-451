import { useId, useState, type ReactNode } from 'react'

import { Icon } from '@/components/icons/Icon'
import { cn } from '@/lib/cn'

import { TOUCH } from './tone'

/** A collapsed-by-default block with a real button as its header. */
export function Disclosure({
  title,
  count,
  defaultOpen = false,
  children,
}: {
  title: string
  count?: string
  defaultOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  const panel = useId()
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'press flex w-full cursor-pointer items-center gap-2 rounded-lg py-1 text-left text-[13px] font-semibold text-fg-2 hover:text-fg',
          TOUCH,
        )}
      >
        <Icon
          name="chevron"
          size={14}
          className={cn('transition-transform', open && 'rotate-90')}
        />
        {title}
        {count && <span className="font-normal text-fg-muted">{count}</span>}
      </button>
      <div id={panel} hidden={!open} className="flex flex-col gap-2">
        {children}
      </div>
    </div>
  )
}
