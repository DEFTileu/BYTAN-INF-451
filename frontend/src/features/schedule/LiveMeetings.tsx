import type { ConflictRead, SectionRead } from '@/api/generated'
import { AlertTriangle } from 'lucide-react'
import { formatSlot, formatWeekdayLong } from '@/lib/time'
import { cn } from '@/lib/cn'

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

export function LiveMeetings({
  sections,
  conflicts = [],
  grid = false,
}: {
  sections: SectionRead[]
  conflicts?: ConflictRead[]
  grid?: boolean
}) {
  const days = DAYS.filter((day) =>
    sections.some((section) => section.slots?.some((slot) => slot.weekday === day)),
  )
  return (
    <div className={cn('space-y-3', grid && 'grid grid-cols-2 gap-3 space-y-0')}>
      {days.map((day) => (
        <section key={day} aria-label={formatWeekdayLong(day)} className="min-w-0">
          <h3 className="mb-2 text-sm font-semibold">{formatWeekdayLong(day)}</h3>
          <ul className="space-y-2">
            {sections
              .flatMap((section) =>
                (section.slots ?? [])
                  .filter((slot) => slot.weekday === day)
                  .map((slot, index) => ({ section, slot, index })),
              )
              .sort((a, b) => a.slot.start.localeCompare(b.slot.start))
              .map(({ section, slot, index }) => {
                const conflict = conflicts.some(
                  (pair) =>
                    pair.first_section_id === section.id || pair.second_section_id === section.id,
                )
                return (
                  <li
                    key={`${section.id}-${index}`}
                    className={cn(
                      'rounded-[var(--radius-md)] border border-[var(--color-border)] p-3 text-sm',
                      conflict && 'border-[var(--color-danger)]',
                    )}
                  >
                    <p className="font-semibold">
                      {section.course_code} · {section.id}
                    </p>
                    <p>
                      {formatSlot(slot)} · {slot.room || 'Room not announced'}
                    </p>
                    <p className="text-[var(--color-fg-muted)]">
                      Instructor: {section.instructor || 'Not announced'}
                    </p>
                    {conflict ? (
                      <p className="font-medium text-[var(--color-danger)]">
                        <AlertTriangle className="mr-1 inline size-4" aria-hidden="true" />
                        Timetable conflict — see draft checks
                      </p>
                    ) : null}
                  </li>
                )
              })}
          </ul>
        </section>
      ))}
      {sections.some((section) => !section.slots?.length) ? (
        <section aria-label="Time not announced">
          <h3 className="text-sm font-semibold">Time not announced</h3>
          <ul>
            {sections
              .filter((section) => !section.slots?.length)
              .map((section) => (
                <li key={section.id}>
                  {section.id} · Instructor: {section.instructor || 'Not announced'}
                </li>
              ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
