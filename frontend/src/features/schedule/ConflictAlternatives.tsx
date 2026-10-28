import type { SectionAlternativesRead } from '@/api/generated'
import { SeatsAsOf } from '@/features/courses/SeatsAsOf'
import { latestSeatsFetchedAt } from '@/lib/seats'
import { formatSlot } from '@/lib/time'

const KINDS: Record<string, string> = { N: 'lecture', P: 'practice', L: 'lab' }

export function ConflictAlternatives({ items }: { items?: SectionAlternativesRead[] | null }) {
  if (!items?.length) return null
  const seatsAt = latestSeatsFetchedAt(items.flatMap((item) => item.alternatives ?? []))
  return (
    <section aria-label="Alternative sections" className="space-y-1 text-xs">
      <p className="font-medium">Alternative sections</p>
      <ul className="space-y-1">
        {items.map((item) => {
          const kind = KINDS[item.kind] ?? item.kind
          return (
            <li key={item.section_id}>
              <span className="font-medium">Instead of {item.section_id}:</span>{' '}
              {item.alternatives?.length ? (
                item.alternatives.map((section, index) => (
                  <span key={section.id}>
                    {index ? '; ' : null}
                    {section.id} ({(section.slots ?? []).map(formatSlot).join(', ')} ·{' '}
                    {section.free_seats} seats free)
                  </span>
                ))
              ) : (
                <span className="text-[var(--color-fg-muted)]">
                  no other {item.course_code} {kind} section fits this selection
                </span>
              )}
            </li>
          )
        })}
      </ul>
      <SeatsAsOf at={seatsAt} />
    </section>
  )
}
