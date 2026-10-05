import type { ReactNode } from 'react'

import { DayAgenda } from '@/features/schedule/DayAgenda'
import { EventBlock } from '@/features/schedule/EventBlock'
import {
  currentDay,
  DAYS,
  DAY_NAMES,
  timeMinutes,
  type ScheduleDay,
  type ScheduleSection,
} from '@/features/schedule/types'
import { cn } from '@/lib/cn'

// An hour occupies 4rem; actual events use fractional minute positions within this frame.
const HOUR_REM = 4
const COLUMNS =
  'grid-cols-[3rem_repeat(7,minmax(0,1fr))] @min-[48rem]:grid-cols-[4rem_repeat(7,minmax(0,1fr))]'

export function WeekCalendar({
  sections,
  overlay,
  today = currentDay(),
}: {
  sections: ScheduleSection[]
  overlay?: ReactNode
  today?: ScheduleDay | null
}) {
  const start = Math.min(
    8 * 60,
    ...sections.map((section) => Math.floor(timeMinutes(section.start) / 60) * 60),
  )
  const end = Math.max(
    18 * 60,
    ...sections.map((section) => Math.ceil(timeMinutes(section.end) / 60) * 60),
  )
  const hours = Array.from({ length: (end - start) / 60 }, (_, index) => start + index * 60)
  const unknownDays = sections.filter((section) => !DAYS.some((day) => day === section.day))
  return (
    <>
      <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)]">
        <div
          aria-hidden="true"
          className={cn('grid border-b border-[var(--color-border)]', COLUMNS)}
        >
          <span />
          {DAYS.map((day) => (
            <span key={day} className="grid place-items-center py-2">
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-xs font-medium',
                  day === today
                    ? 'bg-[var(--color-primary)]/15 text-[var(--color-primary)]'
                    : 'text-[var(--color-fg-muted)]',
                )}
              >
                {day}
              </span>
            </span>
          ))}
        </div>
        <div className={cn('relative grid', COLUMNS)}>
          <div aria-hidden="true">
            {hours.map((minutes) => (
              <div
                key={minutes}
                style={{ height: `${HOUR_REM}rem` }}
                className="px-2 pt-1 text-right text-xs text-[var(--color-fg-muted)] tabular-nums"
              >
                {String(minutes / 60).padStart(2, '0')}:00
              </div>
            ))}
          </div>
          {DAYS.map((day) => (
            <ul
              key={day}
              aria-label={DAY_NAMES[day]}
              className={cn(
                'relative border-l border-[var(--color-border)]',
                day === today && 'bg-[var(--color-primary)]/[0.04]',
              )}
              style={{
                height: `${hours.length * HOUR_REM}rem`,
                backgroundImage:
                  'linear-gradient(to bottom, transparent calc(100% - 1px), var(--color-border) 0)',
                backgroundSize: `100% ${HOUR_REM}rem`,
              }}
            >
              {sections
                .filter((section) => section.day === day)
                .map((section) => (
                  <EventBlock
                    key={section.id}
                    section={section}
                    layout="grid"
                    compact={timeMinutes(section.end) - timeMinutes(section.start) < 90}
                    className="absolute inset-x-0.5"
                    style={{
                      top: `${((timeMinutes(section.start) - start) / 60) * HOUR_REM}rem`,
                      height: `${((timeMinutes(section.end) - timeMinutes(section.start)) / 60) * HOUR_REM}rem`,
                    }}
                  />
                ))}
            </ul>
          ))}
          {overlay ? (
            <div className="absolute inset-0 grid place-items-center p-4 pl-12">{overlay}</div>
          ) : null}
        </div>
      </div>
      {unknownDays.length ? (
        <div className="mt-3">
          <p className="mb-2 text-sm">Additional meetings with unrecognized weekdays</p>
          <DayAgenda sections={unknownDays} />
        </div>
      ) : null}
    </>
  )
}
