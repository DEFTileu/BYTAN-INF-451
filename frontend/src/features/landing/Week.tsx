import { Icon } from '@/components/icons/Icon'
import { kindStyle } from '@/features/timetable/kindStyle'
import { cn } from '@/lib/cn'

import {
  BLOCK_IDS,
  DAYS,
  ROWS,
  block,
  clashes,
  rowTime,
  weekFacts,
  type Layout,
} from './sampleWeek'

const LOCKED = 'border border-dashed border-line-strong bg-muted text-fg-muted'

/** The sample week as a grid. Blocks glide to their new slot whenever `layout` changes. */
export function Week({ layout }: { layout: Layout }) {
  const clashing = new Set(clashes(layout).flat())
  const { freeDays } = weekFacts(layout)

  return (
    <div className="grid grid-cols-[auto_1fr] gap-x-1.5 text-[10px] [--rh:26px] sm:gap-x-2 sm:text-[11px] sm:[--rh:36px] lg:[--rh:clamp(34px,5.4svh,46px)]">
      <div />
      <div className="grid grid-cols-5 pb-1.5 text-center font-medium text-fg-muted">
        {DAYS.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="flex flex-col text-fg-faint">
        {Array.from({ length: ROWS }, (_, row) => (
          <span key={row} className="h-(--rh) -translate-y-1.5">
            {rowTime(row)}
          </span>
        ))}
      </div>
      <div
        className="relative rounded-md"
        style={{
          height: `calc(${ROWS} * var(--rh))`,
          backgroundImage:
            'linear-gradient(var(--color-line-2) 1px, transparent 1px), linear-gradient(to right, var(--color-line-2) 1px, transparent 1px)',
          backgroundSize: '100% var(--rh), 20% 100%',
        }}
      >
        {freeDays.map((day) => (
          <div
            key={day}
            className="absolute inset-y-0 left-0 w-1/5 p-[3px]"
            style={{ transform: `translateX(${day * 100}%)` }}
          >
            <div
              // Waits for the classes to leave the day first.
              style={{ animationDelay: '450ms' }}
              className="anim-fade flex h-full items-center justify-center rounded-md border border-dashed border-success/40 bg-success-bg font-medium text-success"
            >
              Free
            </div>
          </div>
        ))}
        {BLOCK_IDS.map((id, index) => {
          const slot = layout[id]
          if (!slot) return null
          const { code, title, kind, tone, len, locked } = block(id)
          const clash = clashing.has(id)
          const look = locked ? { className: LOCKED, style: {} } : kindStyle(kind, tone, clash)
          return (
            <div
              key={id}
              className="absolute top-0 left-0 w-1/5 p-[1.5px] transition-transform duration-700 ease-move"
              style={{
                height: `calc(${len} * var(--rh))`,
                transform: `translate(${slot[0] * 100}%, calc(${slot[1]} * var(--rh)))`,
                transitionDelay: `${index * 35}ms`,
                zIndex: clash ? 1 : undefined,
              }}
            >
              <div
                className={cn(
                  'anim-land flex h-full flex-col overflow-hidden rounded-md px-1 py-0.5 leading-[1.25] transition-colors duration-500 sm:px-1.5 sm:py-1',
                  look.className,
                )}
                style={{ ...look.style, animationDelay: `${120 + index * 60}ms` }}
              >
                <b className="font-semibold whitespace-nowrap">{code}</b>
                {clash || locked ? (
                  <span className="flex items-center gap-0.5 font-medium">
                    <Icon name={locked ? 'lock' : 'alert'} size={11} />
                    {locked ? 'Locked' : 'Conflict'}
                  </span>
                ) : (
                  len > 1 && <span className="hidden truncate opacity-80 lg:block">{title}</span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
