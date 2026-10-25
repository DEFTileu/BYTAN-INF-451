import type { SectionRead } from '@/api/generated'
import { Alert } from '@/components/ui/Alert'
import { SectionRow } from '@/features/courses/SectionRow'
import { SeatsRefresh } from '@/features/courses/SeatsRefresh'
import { latestSeatsFetchedAt } from '@/lib/seats'

const GROUPS = [
  { kind: 'N', label: 'Lecture', missing: 'No lecture section listed' },
  { kind: 'P', label: 'Practice', missing: 'No practice section listed' },
] as const

/**
 * A course's lecture and practice sections — docs/design/course-catalog.md §4.
 *
 * The API already orders sections (N first, then P, each by number); this only splits them into
 * the two groups and keeps the order it was given.
 */
export function SectionList({
  sections,
  courseCode,
}: {
  sections: SectionRead[]
  courseCode?: string
}) {
  const fetchedAt = latestSeatsFetchedAt(sections)
  if (sections.length === 0) {
    return (
      <Alert tone="warning" title="No sections available" announce={false}>
        No lecture or practice section is listed for this course this semester, so it cannot be
        placed in a timetable.
      </Alert>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {fetchedAt && courseCode ? (
        <SeatsRefresh courseCode={courseCode} fetchedAt={fetchedAt} />
      ) : null}
      {GROUPS.map((group) => {
        const inGroup = sections.filter((section) => section.kind === group.kind)
        return (
          <div key={group.kind} className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-[var(--color-fg-muted)]">{group.label}</h3>
            {inGroup.length === 0 ? (
              <p className="text-sm text-[var(--color-fg-muted)]">{group.missing}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {inGroup.map((section) => (
                  <SectionRow key={section.id} section={section} groupLabel={group.label} />
                ))}
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )
}
