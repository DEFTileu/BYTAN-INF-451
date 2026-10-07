import type { AssistantChatResponse, SectionRead } from '@/api/generated'
import { Button } from '@/components/ui/Button'
import { SectionRow } from '@/features/courses/SectionRow'

const KIND_LABELS: Record<string, string> = { N: 'Lecture', P: 'Practice', L: 'Lab' }

export function AssistantSections({
  response,
  selected = [],
  onSelect,
  busy = false,
}: {
  response: AssistantChatResponse
  selected?: SectionRead[]
  onSelect?: (section: SectionRead) => void
  busy?: boolean
}) {
  const sections = response.section_details ?? []
  const missingDetails = (response.sections ?? []).filter(
    (id) => !sections.some((section) => section.id === id),
  )
  const courseCodes = [...new Set(sections.map((section) => section.course_code))]

  return (
    <div className="space-y-4">
      {courseCodes.map((code) => {
        const courseSections = sections.filter((section) => section.course_code === code)
        const kinds = [...new Set(courseSections.map((section) => section.kind))]
        const fetchedAt = response.sections_fetched_at?.[code]

        return (
          <section key={code} aria-label={`${code} sections`} className="space-y-3">
            <p className="font-semibold">{code} sections</p>
            {fetchedAt ? (
              <p className="text-xs text-[var(--color-fg-muted)]">
                Received <time dateTime={fetchedAt}>{new Date(fetchedAt).toLocaleString()}</time>.{' '}
                Seat counts are a source snapshot and may have changed.
              </p>
            ) : (
              <p className="text-xs text-[var(--color-fg-muted)]">
                Receipt time unavailable. Seat counts may have changed.
              </p>
            )}
            {kinds.map((kind) => (
              <div key={kind} className="space-y-2">
                <p className="text-sm font-medium">{KIND_LABELS[kind] ?? kind}</p>
                <div className="space-y-3">
                  {courseSections
                    .filter((section) => section.kind === kind)
                    .map((section) => (
                      <div key={section.id} className="space-y-2">
                        <ul>
                          <SectionRow
                            section={section}
                            groupLabel={KIND_LABELS[kind] ?? kind}
                            snapshot
                          />
                        </ul>
                        {onSelect ? (
                          <Button
                            variant="secondary"
                            disabled={busy || selected.some((item) => item.id === section.id)}
                            onClick={() => onSelect(section)}
                          >
                            {selected.some((item) => item.id === section.id)
                              ? 'Selected'
                              : selected.find(
                                    (item) =>
                                      item.course_code === section.course_code &&
                                      item.kind === section.kind,
                                  )
                                ? `Replace ${selected.find((item) => item.course_code === section.course_code && item.kind === section.kind)?.id}`
                                : `Add ${section.id} to draft`}
                          </Button>
                        ) : null}
                      </div>
                    ))}
                </div>
              </div>
            ))}
          </section>
        )
      })}
      {missingDetails.length > 0 ? (
        <div className="space-y-2">
          <p className="text-xs text-[var(--color-fg-muted)]">
            Instructor, timetable and seat details were not returned for these sections.
          </p>
          <ul className="space-y-1 font-mono text-sm">
            {missingDetails.map((id) => (
              <li key={id} className="break-words">
                {id}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
