import type { ReactNode } from 'react'

import { EventBlock } from '@/features/schedule/EventBlock'
import {
  currentDay,
  DAYS,
  DAY_NAMES,
  MIN_LAST_SLOT,
  slotEnd,
  slotStart,
  type ScheduleDay,
  type ScheduleSection,
} from '@/features/schedule/types'
import { cn } from '@/lib/cn'

/** Height of one 50-minute slot, in rem: a two-slot section fits course, code/time and teacher. */
const ROW_REM = 3.5
const COLUMNS =
  'grid-cols-[3rem_repeat(6,minmax(0,1fr))] @min-[48rem]:grid-cols-[4rem_repeat(6,minmax(0,1fr))]'

/**
 * The week as SDU's own grid: one row per 50-minute slot, Monday to Saturday, and a section as one
 * block spanning the rows of its slots. Empty cells stay blank on a hairline grid.
 *
 * Every day column is a `<ul>` labelled with the day, so the grid is also a list for a screen
 * reader (docs/design-system.md: "a timetable grid must also be readable as a list"); there is no
 * second, duplicate list beside it. Nothing here decides anything about the times — placing a
 * returned slot on screen is presentation (react-frontend: overlap belongs to the backend).
 */
export function WeekCalendar({
  sections,
  overlay,
  today = currentDay(),
}: {
  sections: ScheduleSection[]
  /** Drawn over the empty grid — the empty state keeps the week's frame. */
  overlay?: ReactNode
  /** The column to highlight; null highlights none. */
  today?: ScheduleDay | null
}) {
  const lastSlot = Math.max(
    MIN_LAST_SLOT,
    ...sections.map((section) => section.slot + section.slots - 1),
  )
  const rows = Array.from({ length: lastSlot + 1 }, (_, index) => index)

  return (
    <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)]">
      <div aria-hidden="true" className={cn('grid border-b border-[var(--color-border)]', COLUMNS)}>
        <span />
        {DAYS.map((day) => (
          <span key={day} className="grid place-items-center py-2">
            <span
              className={cn(
                'rounded-full px-2.5 py-0.5 text-xs font-medium',
                day === today
                  ? 'bg-[var(--color-primary)]/15 text-[var(--color-primary)]'
                  : 'text-[var(--color-fg-muted)]',
              )}
            >
              {DAY_NAMES[day].slice(0, 3)}
            </span>
          </span>
        ))}
      </div>

      <div className={cn('relative grid', COLUMNS)}>
        <div aria-hidden="true">
          {rows.map((slot) => (
            <div
              key={slot}
              style={{ height: `${ROW_REM}rem` }}
              className="flex flex-col items-end px-2 pt-1.5 leading-tight tabular-nums"
            >
              <span className="text-xs text-[var(--color-fg)]">{slotStart(slot)}</span>
              <span className="hidden text-[11px] text-[var(--color-fg-subtle)] @min-[48rem]:block">
                {slotEnd(slot)}
              </span>
            </div>
          ))}
        </div>

        {DAYS.map((day) => (
          <ul
            key={day}
            aria-label={DAY_NAMES[day]}
            style={{
              gridTemplateRows: `repeat(${rows.length}, ${ROW_REM}rem)`,
              backgroundImage:
                'linear-gradient(to bottom, transparent calc(100% - 1px), var(--color-border) 0)',
              backgroundSize: `100% ${ROW_REM}rem`,
            }}
            className={cn(
              'grid border-l border-[var(--color-border)]',
              day === today && 'bg-[var(--color-primary)]/[0.04]',
            )}
          >
            {sections
              .filter((section) => section.day === day)
              .map((section) => (
                // Overlapping sections in one day would stack here, the later over the earlier —
                // there are none in the prototype data, and detecting them is the backend's job
                // (BYTAN-24). When the builder can return a clash, it needs lanes and a marker.
                <EventBlock
                  key={section.id}
                  section={section}
                  layout="grid"
                  compact={section.slots < 2}
                  className="m-1"
                  style={{
                    gridRow: `${section.slot + 1} / span ${section.slots}`,
                    // Fills in the order the sections were chosen, 45ms apart.
                    animationDelay: `${sections.indexOf(section) * 45}ms`,
                  }}
                />
              ))}
          </ul>
        ))}

        {overlay ? (
          <div className="absolute inset-0 grid place-items-center p-4 pl-12 @min-[48rem]:pl-16">
            {overlay}
          </div>
        ) : null}
      </div>
    </div>
  )
}
