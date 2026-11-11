import type { ConflictRead, SectionRead } from '@/api/generated'
import { AlertTriangle } from 'lucide-react'
import { formatSlot, formatWeekdayLong } from '@/lib/time'
import { cn } from '@/lib/cn'
import { scheduleCopy } from '@/features/schedule/scheduleCopy'

const sectionLabel = (section: SectionRead) =>
  `${section.course_code} · ${section.kind}-${section.number}`

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

export function LiveMeetings({
  sections,
  conflicts = [],
  grid = false,
  language = 'en',
}: {
  sections: SectionRead[]
  conflicts?: ConflictRead[]
  grid?: boolean
  language?: string
}) {
  const copy = scheduleCopy(language)
  const days = DAYS.filter((day) =>
    sections.some((section) => section.slots?.some((slot) => slot.weekday === day)),
  )
  return (
    <div className={cn('space-y-3', grid && 'grid grid-cols-2 gap-3 space-y-0')}>
      {days.map((day) => (
        <section key={day} aria-label={formatWeekdayLong(day, language)} className="min-w-0">
          <h3 className="mb-2 text-sm font-semibold">{formatWeekdayLong(day, language)}</h3>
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
                      {sectionLabel(section)}{' '}
                      <span className="font-normal text-[var(--color-fg-muted)]">
                        {copy.kinds[section.kind] ?? ''}
                      </span>
                    </p>
                    <p>
                      {formatSlot(slot, language)} · {slot.room || copy.room}
                    </p>
                    <p className="text-[var(--color-fg-muted)]">
                      {copy.instructor}: {section.instructor || copy.unknownInstructor}
                    </p>
                    {conflict ? (
                      <p className="font-medium text-[var(--color-danger)]">
                        <AlertTriangle className="mr-1 inline size-4" aria-hidden="true" />
                        {copy.conflict}
                      </p>
                    ) : null}
                  </li>
                )
              })}
          </ul>
        </section>
      ))}
      {sections.some((section) => !section.slots?.length) ? (
        <section aria-label={copy.timeNotAnnounced}>
          <h3 className="text-sm font-semibold">{copy.timeNotAnnounced}</h3>
          <ul>
            {sections
              .filter((section) => !section.slots?.length)
              .map((section) => (
                <li key={section.id}>
                  {sectionLabel(section)} · {copy.instructor}:{' '}
                  {section.instructor || copy.unknownInstructor}
                </li>
              ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
