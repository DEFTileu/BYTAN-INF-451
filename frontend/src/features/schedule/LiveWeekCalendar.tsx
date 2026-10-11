import { useState } from 'react'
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
  const [details, setDetails] = useState<string | null>(null)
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
  // Compress breaks so a 50-minute lesson fills one displayed period.
  const position = (time: string) => {
    const offset = minutes(time) - firstMinute
    return Math.floor(offset / 60) * 44 + Math.round((Math.min(50, offset % 60) / 50) * 44)
  }
  const duration = 11 * 44
  const periods = Array.from({ length: 11 }, (_, index) => firstMinute + index * 60)
  const outside = meetings.filter(
    ({ slot }) => minutes(slot.start) < firstMinute || minutes(slot.end) > lastMinute,
  )
  const days = meetings.some(({ slot }) => slot.weekday === 'sunday') ? [...DAYS, 'sunday'] : DAYS
  const breakOnly = meetings.filter(
    ({ slot }) =>
      minutes(slot.start) >= firstMinute &&
      minutes(slot.end) <= lastMinute &&
      position(slot.end) === position(slot.start),
  )
  const untimed = sections.filter((section) => !section.slots?.length)
  return (
    <div className="min-w-0 space-y-3">
      <section
        aria-label="Weekly meeting grid"
        tabIndex={0}
        className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--color-border)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
      >
        {/* Keep a readable minimum on small screens; all days fit a desktop preview. */}
        <div
          className="grid"
          style={{
            gridTemplateColumns: `5rem repeat(${days.length}, minmax(0, 1fr))`,
            minWidth: '36rem',
          }}
        >
          <div className="sticky top-0 left-0 z-30 flex h-8 items-center justify-center bg-[var(--color-surface)] text-xs font-semibold">
            {copy.time}
          </div>
          {days.map((day) => (
            <h3
              key={day}
              title={formatWeekdayLong(day, language)}
              className="sticky top-0 z-20 flex h-8 items-center justify-center border-l border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-xs font-semibold"
            >
              <span className="truncate">{formatWeekdayLong(day, language)}</span>
            </h3>
          ))}
          <div
            className="sticky left-0 z-10 grid bg-[var(--color-surface)]"
            style={{ gridTemplateRows: `repeat(${duration}, 1px)` }}
          >
            {periods.map((hour) => (
              <p
                key={hour}
                className="border-t border-[var(--color-border)] pt-1 text-center text-[10px] tabular-nums"
                style={{
                  gridRow: `${((hour - firstMinute) / 60) * 44 + 1} / span 44`,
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
                gridTemplateRows: `repeat(${duration}, 1px)`,
                gridTemplateColumns: conflicts.length
                  ? `repeat(${Math.max(1, new Set(meetings.filter(({ slot }) => slot.weekday === day && minutes(slot.start) >= firstMinute && minutes(slot.end) <= lastMinute).map(({ section }) => section.id)).size)}, minmax(0, 1fr))`
                  : 'minmax(0, 1fr)',
                backgroundImage:
                  'repeating-linear-gradient(to bottom, var(--color-border) 0, var(--color-border) 1px, transparent 1px, transparent 44px)',
              }}
            >
              {meetings
                .filter(
                  ({ slot }) =>
                    slot.weekday === day &&
                    minutes(slot.start) >= firstMinute &&
                    minutes(slot.end) <= lastMinute &&
                    position(slot.end) > position(slot.start),
                )
                .map(({ section, slot, index }) => (
                  <li
                    key={`${section.id}-${index}`}
                    style={{
                      gridRow: `${position(slot.start) + 1} / span ${Math.max(1, position(slot.end) - position(slot.start))}`,
                      gridColumn: conflicts.length
                        ? [
                            ...new Set(
                              meetings
                                .filter(
                                  ({ slot }) =>
                                    slot.weekday === day &&
                                    minutes(slot.start) >= firstMinute &&
                                    minutes(slot.end) <= lastMinute &&
                                    position(slot.end) > position(slot.start),
                                )
                                .map(({ section }) => section.id),
                            ),
                          ].indexOf(section.id) + 1
                        : 1,
                    }}
                    title={`${section.course_code} · ${section.kind}-${section.number} · ${formatTime(slot.start)}–${formatTime(slot.end)} · ${section.instructor || copy.unknownInstructor} · ${slot.room || copy.room}`}
                    className="relative min-w-0 overflow-hidden border-b border-[var(--color-border)] bg-[var(--color-info-bg)] px-1 py-1 text-xs leading-4 text-[var(--color-fg)] focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
                  >
                    <button
                      type="button"
                      className="absolute inset-0 z-10 focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
                      aria-label={`Details: ${section.course_code} ${section.kind}-${section.number}, ${formatTime(slot.start)}–${formatTime(slot.end)}`}
                      aria-expanded={details === `${section.id}-${index}`}
                      onClick={() =>
                        setDetails(
                          details === `${section.id}-${index}` ? null : `${section.id}-${index}`,
                        )
                      }
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') setDetails(null)
                      }}
                    />
                    <p className="truncate font-semibold">
                      {section.course_code} · {section.kind}-{section.number}
                    </p>
                    <p className="truncate tabular-nums">
                      {formatTime(slot.start)}–{formatTime(slot.end)}
                    </p>
                    <p
                      className="sr-only"
                      aria-label={`${copy.instructor}: ${section.instructor || copy.unknownInstructor}`}
                    >
                      <span>{section.instructor || copy.unknownInstructor}</span>
                    </p>
                    <p className="sr-only">{slot.room || copy.room}</p>
                  </li>
                ))}
            </ul>
          ))}
        </div>
      </section>
      {meetings
        .filter(({ section, index }) => details === `${section.id}-${index}`)
        .map(({ section, slot, index }) => (
          <section
            key={`${section.id}-${index}`}
            aria-label="Meeting details"
            className="rounded-[var(--radius-sm)] border border-[var(--color-border)] p-2 text-xs"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setDetails(null)
            }}
          >
            <p className="font-semibold">
              {section.course_code} · {section.kind}-{section.number}
            </p>
            <p>
              {formatWeekdayLong(slot.weekday, language)} · {formatTime(slot.start)}–
              {formatTime(slot.end)}
            </p>
            <p>
              {section.instructor || copy.unknownInstructor} · {slot.room || copy.room}
            </p>
            <button
              type="button"
              className="mt-1 min-h-8 underline"
              onClick={() => setDetails(null)}
            >
              Close details
            </button>
          </section>
        ))}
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
      {breakOnly.length ? (
        <section aria-label="Meetings during period breaks">
          {breakOnly.map(({ section, slot, index }) => (
            <p key={`${section.id}-${index}`} className="text-xs">
              {section.course_code} · {formatWeekdayLong(slot.weekday, language)} ·{' '}
              {formatTime(slot.start)}–{formatTime(slot.end)} ·{' '}
              {section.instructor || copy.unknownInstructor} · {slot.room || copy.room}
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
