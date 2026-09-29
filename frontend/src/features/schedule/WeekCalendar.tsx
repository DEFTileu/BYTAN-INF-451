import type { ReactNode } from 'react'

import { EventBlock } from '@/features/schedule/EventBlock'
import { DAYS, DAY_NAMES, type ScheduleSection } from '@/features/schedule/types'

/** Height of one hour, in rem. 3.5rem = 56px: a two-hour section fits course, code/time and teacher. */
const HOUR_REM = 3.5
/** The morning edge of the grid unless a section starts earlier. */
const DAY_START = 9
/** Room above the first line and below the last, so the 9:00 and closing labels are not clipped. */
const INSET_REM = 0.5

/**
 * The week as a calendar: a time gutter, faint hour lines, and each section positioned by its
 * start and length — so a two-hour class *looks* two hours long and a gap reads as free time.
 *
 * Every day column is a `<ul>` labelled with the day, so the grid is also a list for a screen
 * reader (docs/design-system.md: "a timetable grid must also be readable as a list"); there is no
 * second, duplicate list beside it. Nothing here decides anything about the times — positioning a
 * returned time on screen is presentation (react-frontend: overlap belongs to the backend).
 */
export function WeekCalendar({
  sections,
  overlay,
}: {
  sections: ScheduleSection[]
  /** Drawn over the empty grid — the empty state keeps the week's frame. */
  overlay?: ReactNode
}) {
  // Both edges follow the data, so an 8:00 class is not clipped off the top any more than a
  // 17:00 one is off the bottom.
  const dayStart = Math.min(DAY_START, ...sections.map((section) => section.start))
  const dayEnd = Math.max(17, ...sections.map((section) => section.end))
  const hours = Array.from({ length: dayEnd - dayStart + 1 }, (_, index) => dayStart + index)
  const top = (hour: number) => `${(hour - dayStart) * HOUR_REM + INSET_REM}rem`

  return (
    <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)]">
      <div
        aria-hidden="true"
        className="grid grid-cols-[3rem_repeat(5,minmax(0,1fr))] border-b border-[var(--color-border)]"
      >
        <span />
        {DAYS.map((day) => (
          <span
            key={day}
            className="py-2.5 text-center text-xs font-medium text-[var(--color-fg-muted)]"
          >
            {day}
          </span>
        ))}
      </div>

      <div
        className="relative grid grid-cols-[3rem_repeat(5,minmax(0,1fr))]"
        style={{ height: `${(dayEnd - dayStart) * HOUR_REM + INSET_REM * 2}rem` }}
      >
        {/* Hour labels sit on their line, not inside the slot below it, like a paper diary. */}
        <div aria-hidden="true" className="relative">
          {hours.map((hour) => (
            <span
              key={hour}
              style={{ top: top(hour) }}
              className="absolute right-2 -translate-y-1/2 text-[11px] text-[var(--color-fg-subtle)] tabular-nums"
            >
              {hour}:00
            </span>
          ))}
        </div>

        {/* Lines across the day columns only; the gutter stays clean. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 left-12">
          {hours.map((hour) => (
            <span
              key={hour}
              style={{ top: top(hour) }}
              className="absolute inset-x-0 border-t border-[var(--color-border)]/60"
            />
          ))}
        </div>

        {DAYS.map((day) => (
          <ul
            key={day}
            aria-label={DAY_NAMES[day]}
            className="relative border-l border-[var(--color-border)]/60"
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
                  compact={section.end - section.start < 2}
                  className="absolute inset-x-1"
                  style={{
                    top: `calc(${top(section.start)} + 2px)`,
                    height: `calc(${(section.end - section.start) * HOUR_REM}rem - 4px)`,
                    // Fills in the order the sections were chosen, 45ms apart.
                    animationDelay: `${sections.indexOf(section) * 45}ms`,
                  }}
                />
              ))}
          </ul>
        ))}

        {overlay ? (
          <div className="absolute inset-0 left-12 grid place-items-center p-4">{overlay}</div>
        ) : null}
      </div>
    </div>
  )
}
