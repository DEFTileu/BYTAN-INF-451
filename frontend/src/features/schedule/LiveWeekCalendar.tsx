import { useId } from 'react'
import { UserRound } from 'lucide-react'
import type { ConflictRead, SectionRead } from '@/api/generated'
import { formatTime, formatWeekdayLong } from '@/lib/time'
import { LiveMeetings } from '@/features/schedule/LiveMeetings'
import { scheduleCopy } from '@/features/schedule/scheduleCopy'
import { Alert } from '@/components/ui/Alert'

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

export function LiveWeekCalendar({
  sections,
  conflicts = [],
  language,
}: {
  sections: SectionRead[]
  conflicts?: ConflictRead[]
  language?: string
}) {
  const helpId = useId()
  const copy = scheduleCopy(language)
  const meetings = sections.flatMap((section) =>
    (section.slots ?? []).map((slot, index) => ({ section, slot, index })),
  )
  if (!meetings.length)
    return (
      <Alert title={copy.noTimes} quiet announce={false}>
        <LiveMeetings sections={sections} />
      </Alert>
    )
  const firstMinute = 8 * 60 + 30
  const lastMinute = 19 * 60 + 20
  const duration = lastMinute - firstMinute
  const periods = Array.from({ length: 11 }, (_, index) => firstMinute + index * 60)
  const outside = meetings.filter(
    ({ slot }) => minutes(slot.start) < firstMinute || minutes(slot.end) > lastMinute,
  )
  const days = meetings.some(({ slot }) => slot.weekday === 'sunday') ? [...DAYS, 'sunday'] : DAYS
  const untimed = sections.filter((section) => !section.slots?.length)
  return (
    <div className="min-w-0 space-y-3">
      <p id={helpId} className="text-xs text-[var(--color-fg-muted)]">
        {copy.scroll}
      </p>
      <section
        aria-label="Weekly meeting grid"
        aria-describedby={helpId}
        tabIndex={0}
        className="max-h-128 overflow-auto rounded-[var(--radius-md)] border border-[var(--color-border)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
      >
        {/* Keep each day at least 8rem wide so teacher/time remain readable in a narrow canvas. */}
        <div
          className="grid"
          style={{
            gridTemplateColumns: `7rem repeat(${days.length}, minmax(8rem, 1fr))`,
            minWidth: `${7 + days.length * 8}rem`,
          }}
        >
          <div className="sticky top-0 left-0 z-30 flex h-10 items-center justify-center border-b border-[var(--color-border)] bg-[var(--color-surface)] text-xs font-semibold">
            {copy.time}
          </div>
          {days.map((day) => (
            <h3
              key={day}
              className="sticky top-0 z-20 flex h-10 items-center justify-center border-b border-l border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-xs font-semibold"
            >
              {formatWeekdayLong(day, language)}
            </h3>
          ))}
          <div
            className="sticky left-0 z-10 grid bg-[var(--color-surface)]"
            style={{ gridTemplateRows: `repeat(${duration}, 0.1rem)` }}
          >
            {periods.map((hour) => (
              <p
                key={hour}
                className="border-t border-[var(--color-border)] pt-1 text-center text-xs tabular-nums"
                style={{
                  gridRow: `${hour - firstMinute + 1} / span ${Math.min(60, lastMinute - hour)}`,
                }}
              >
                {String(Math.floor(hour / 60)).padStart(2, '0')}:30–
                {String(Math.floor(hour / 60) + 1).padStart(2, '0')}:20
              </p>
            ))}
          </div>
          {days.map((day) => (
            <ul
              key={day}
              aria-label={`${formatWeekdayLong(day)} grid meetings`}
              className="grid border-l border-[var(--color-border)]"
              style={{
                gridTemplateRows: `repeat(${duration}, 0.1rem)`,
                gridTemplateColumns: conflicts.length
                  ? `repeat(${Math.max(1, new Set(meetings.filter(({ slot }) => slot.weekday === day && minutes(slot.start) >= firstMinute && minutes(slot.end) <= lastMinute).map(({ section }) => section.id)).size)}, minmax(0, 1fr))`
                  : 'minmax(0, 1fr)',
                backgroundImage:
                  'repeating-linear-gradient(to bottom, var(--color-border) 0, var(--color-border) 1px, transparent 1px, transparent 6rem)',
              }}
            >
              {meetings
                .filter(
                  ({ slot }) =>
                    slot.weekday === day &&
                    minutes(slot.start) >= firstMinute &&
                    minutes(slot.end) <= lastMinute,
                )
                .map(({ section, slot, index }) => (
                  <li
                    key={`${section.id}-${index}`}
                    style={{
                      gridRow: `${minutes(slot.start) - firstMinute + 1} / span ${Math.max(1, minutes(slot.end) - minutes(slot.start))}`,
                      gridColumn: conflicts.length
                        ? [
                            ...new Set(
                              meetings
                                .filter(
                                  ({ slot }) =>
                                    slot.weekday === day &&
                                    minutes(slot.start) >= firstMinute &&
                                    minutes(slot.end) <= lastMinute,
                                )
                                .map(({ section }) => section.id),
                            ),
                          ].indexOf(section.id) + 1
                        : 1,
                    }}
                    className="relative min-w-0 overflow-auto rounded-[var(--radius-sm)] border border-[var(--color-primary)] bg-[var(--color-info-bg)] p-2 text-xs leading-4 text-[var(--color-fg)]"
                  >
                    <p className="break-words font-semibold">
                      {section.course_code} · {section.kind}-{section.number}
                    </p>
                    <p className="tabular-nums">
                      {formatTime(slot.start)}–{formatTime(slot.end)}
                    </p>
                    <p
                      className="flex items-start gap-1 break-words"
                      aria-label={`${copy.instructor}: ${section.instructor || copy.unknownInstructor}`}
                    >
                      <UserRound className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                      <span>{section.instructor || copy.unknownInstructor}</span>
                    </p>
                    <p className="break-words">{slot.room || copy.room}</p>
                  </li>
                ))}
            </ul>
          ))}
        </div>
      </section>
      {conflicts.length ? (
        <Alert title="Timetable conflicts" tone="warning" quiet>
          {conflicts.map((conflict, index) => (
            <p key={index}>{conflict.description}</p>
          ))}
        </Alert>
      ) : null}
      {outside.length ? (
        <section aria-label="Meetings outside displayed periods">
          <Alert title="Meetings outside 08:30–19:20" quiet />
          {outside.map(({ section, slot, index }) => (
            <p key={`${section.id}-${index}`} className="text-xs">
              {section.course_code} · {formatWeekdayLong(slot.weekday, language)} ·{' '}
              {formatTime(slot.start)}–{formatTime(slot.end)}
            </p>
          ))}
        </section>
      ) : null}
      {untimed.length ? (
        <section aria-label={copy.missingTimes}>
          <LiveMeetings sections={untimed} />
        </section>
      ) : null}
    </div>
  )
}
