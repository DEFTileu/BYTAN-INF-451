import type { ConflictRead, SectionRead } from '@/api/generated'
import { formatSlot, formatWeekdayLong } from '@/lib/time'
import { cn } from '@/lib/cn'
import { LiveMeetings } from '@/features/schedule/LiveMeetings'
import { Alert } from '@/components/ui/Alert'

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

export function LiveWeekCalendar({
  sections,
  conflicts = [],
}: {
  sections: SectionRead[]
  conflicts?: ConflictRead[]
}) {
  const meetings = sections.flatMap((section) =>
    (section.slots ?? []).map((slot, index) => ({ section, slot, index })),
  )
  if (!meetings.length) return null
  if (conflicts.length)
    return (
      <section aria-label="Weekly meeting grid">
        <Alert title="Conflicting meetings shown as a readable agenda" quiet announce={false}>
          Both sections remain visible. Resolve the reported conflicts to see the time grid.
        </Alert>
        <LiveMeetings sections={sections} conflicts={conflicts} />
      </section>
    )
  const firstMinute =
    Math.floor(Math.min(...meetings.map(({ slot }) => minutes(slot.start))) / 60) * 60
  const lastMinute = Math.ceil(Math.max(...meetings.map(({ slot }) => minutes(slot.end))) / 60) * 60
  const duration = Math.max(60, lastMinute - firstMinute)
  const hours = Array.from(
    { length: Math.ceil(duration / 60) },
    (_, index) => firstMinute + index * 60,
  )
  const days = DAYS.filter((day) => meetings.some(({ slot }) => slot.weekday === day))
  return (
    <section
      aria-label="Weekly meeting grid"
      className="mt-3 grid gap-2"
      style={{ gridTemplateColumns: `3rem repeat(${days.length}, minmax(0, 1fr))` }}
    >
      <div aria-hidden="true">
        <div className="h-8" />
        {hours.map((hour) => (
          <p key={hour} className="h-24 text-xs tabular-nums">
            {String(Math.floor(hour / 60)).padStart(2, '0')}:00
          </p>
        ))}
      </div>
      {days.map((day) => {
        const dayMeetings = meetings.filter(({ slot }) => slot.weekday === day)
        return (
          <div key={day} className="min-w-0">
            <h3 className="h-8 text-xs font-semibold">{formatWeekdayLong(day)}</h3>
            <ul
              aria-label={`${formatWeekdayLong(day)} grid meetings`}
              className="grid border-l border-[var(--color-border)]"
              style={{
                gridTemplateRows: `repeat(${duration}, 0.1rem)`,
                gridTemplateColumns: 'minmax(0, 1fr)',
              }}
            >
              {dayMeetings.map(({ section, slot, index }) => (
                <li
                  key={`${section.id}-${index}`}
                  style={{
                    gridRow: `${minutes(slot.start) - firstMinute + 1} / span ${Math.max(1, minutes(slot.end) - minutes(slot.start))}`,
                    gridColumn: 1,
                  }}
                  className={cn(
                    'min-w-0 overflow-auto rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] p-1 text-xs',
                    conflicts.some(
                      (pair) =>
                        pair.first_section_id === section.id ||
                        pair.second_section_id === section.id,
                    ) && 'border-[var(--color-danger)]',
                  )}
                >
                  <p className="break-words font-semibold">{section.id}</p>
                  <p>{formatSlot(slot)}</p>
                  <p>{slot.room || 'Room not announced'}</p>
                  <p>{section.instructor || 'Instructor not announced'}</p>
                  {conflicts.some(
                    (pair) =>
                      pair.first_section_id === section.id || pair.second_section_id === section.id,
                  ) ? (
                    <p>Timetable conflict</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </section>
  )
}
