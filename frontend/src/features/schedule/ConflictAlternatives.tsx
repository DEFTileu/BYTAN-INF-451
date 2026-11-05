import type { SectionAlternativesRead } from '@/api/generated'
import { SeatsAsOf } from '@/features/courses/SeatsAsOf'
import { latestSeatsFetchedAt } from '@/lib/seats'
import { formatSlot } from '@/lib/time'
import { scheduleCopy } from '@/features/schedule/scheduleCopy'

export const SECTION_KIND_LABELS: Record<string, string> = {
  N: 'lecture',
  P: 'practice',
  L: 'lab',
}

export function ConflictAlternatives({
  items,
  language = 'en',
}: {
  items?: SectionAlternativesRead[] | null
  language?: string
}) {
  if (!items?.length) return null
  const copy = scheduleCopy(language)
  const seatsAt = latestSeatsFetchedAt(items.flatMap((item) => item.alternatives ?? []))
  return (
    <section aria-label={copy.alternativeSections} className="space-y-1 text-xs">
      <p className="font-medium">{copy.alternativeSections}</p>
      <ul className="space-y-1">
        {items.map((item) => {
          const kind = copy.kinds[item.kind] ?? item.kind
          const unverified = item.unverified_section_ids ?? []
          return (
            <li key={item.section_id}>
              <span className="font-medium">{copy.insteadOf(item.section_id)}</span>{' '}
              {item.alternatives?.length ? (
                item.alternatives.map((section, index) => (
                  <span key={section.id}>
                    {index ? '; ' : null}
                    {section.id} (
                    {(section.slots ?? []).map((slot) => formatSlot(slot, language)).join(', ')} ·{' '}
                    {copy.seatsFree(section.free_seats)})
                  </span>
                ))
              ) : unverified.length ? (
                <span className="text-[var(--color-fg-muted)]">
                  {copy.noConfirmed(item.course_code, kind)}
                </span>
              ) : (
                <span className="text-[var(--color-fg-muted)]">
                  {copy.noOther(item.course_code, kind)}
                </span>
              )}
              {unverified.length ? (
                <span className="block text-[var(--color-fg-muted)]">
                  {copy.unknownTimes}: {unverified.join(', ')}
                </span>
              ) : null}
            </li>
          )
        })}
      </ul>
      <SeatsAsOf at={seatsAt} language={language} />
    </section>
  )
}
