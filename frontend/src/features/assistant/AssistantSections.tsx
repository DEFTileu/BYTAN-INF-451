import type { AssistantChatResponse, SectionRead } from '@/api/generated'
import { Button } from '@/components/ui/Button'
import { SectionRow } from '@/features/courses/SectionRow'
import { guidedCopy } from './guidedCopy'

export function AssistantSections({
  response,
  selected = [],
  onSelect,
  busy = false,
  language = 'en',
}: {
  response: AssistantChatResponse
  selected?: SectionRead[]
  onSelect?: (section: SectionRead) => void
  busy?: boolean
  language?: string
}) {
  const copy = guidedCopy(language)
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
          <section key={code} aria-label={copy.sectionsOf(code)} className="space-y-3">
            <p className="font-semibold">{copy.sectionsOf(code)}</p>
            {fetchedAt ? (
              <p className="text-xs text-[var(--color-fg-muted)]">
                {copy.received}{' '}
                <time dateTime={fetchedAt}>{new Date(fetchedAt).toLocaleString()}</time>.{' '}
                {copy.snapshotNote}
              </p>
            ) : (
              <p className="text-xs text-[var(--color-fg-muted)]">{copy.noReceipt}</p>
            )}
            {kinds.map((kind) => (
              <div key={kind} className="space-y-2">
                <p className="text-sm font-medium">{copy.kinds[kind] ?? kind}</p>
                <div className="space-y-3">
                  {courseSections
                    .filter((section) => section.kind === kind)
                    .map((section) => (
                      <div key={section.id} className="space-y-2">
                        <ul>
                          <SectionRow
                            section={section}
                            groupLabel={copy.kinds[kind] ?? kind}
                            snapshot
                            language={language}
                          />
                        </ul>
                        {onSelect ? (
                          <Button
                            variant="secondary"
                            disabled={busy || selected.some((item) => item.id === section.id)}
                            onClick={() => onSelect(section)}
                          >
                            {selected.some((item) => item.id === section.id)
                              ? copy.selectedSection
                              : selected.find(
                                    (item) =>
                                      item.course_code === section.course_code &&
                                      item.kind === section.kind,
                                  )
                                ? copy.replaceSection(
                                    selected.find(
                                      (item) =>
                                        item.course_code === section.course_code &&
                                        item.kind === section.kind,
                                    )?.id ?? '',
                                  )
                                : copy.addSection(section.id)}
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
          <p className="text-xs text-[var(--color-fg-muted)]">{copy.missingDetails}</p>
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
