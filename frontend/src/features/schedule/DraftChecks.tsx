import type { AssistantDraftRead } from '@/api/generated'
import { Alert } from '@/components/ui/Alert'
import { ConflictAlternatives } from '@/features/schedule/ConflictAlternatives'

const KINDS: Record<string, string> = { N: 'lecture', P: 'practice', L: 'lab' }

export function DraftChecks({ draft }: { draft: AssistantDraftRead }) {
  const check = draft.validation
  const unverifiedRules = [
    ...(check.prerequisites_known === false ? ['prerequisites'] : []),
    ...(check.section_combination_known === false ? ['required section combinations'] : []),
  ]
  return (
    <section aria-label="Draft checks" className="space-y-2 text-sm">
      <h3 className="font-semibold">Draft checks</h3>
      {(check.conflicts ?? []).length ? (
        <>
          {(check.conflicts ?? []).map((conflict, index) => (
            <Alert
              key={index}
              tone="danger"
              title={`Timetable conflict: ${conflict.first_section_id} / ${conflict.second_section_id}`}
              announce={false}
            >
              {conflict.description}
            </Alert>
          ))}
          <ConflictAlternatives items={check.conflict_alternatives} />
        </>
      ) : (
        <Alert
          title={
            (check.missing_schedule_section_ids ?? []).length ||
            (draft.missing_section_ids ?? []).length
              ? 'Conflict check incomplete — meeting data unavailable'
              : 'No timetable conflicts found in returned meeting data'
          }
          quiet
          announce={false}
        />
      )}
      {(check.missing_kinds ?? []).map((group) => (
        <Alert
          key={`${group.course_code}-${group.kind}`}
          tone="warning"
          title={`${group.course_code}: Missing ${KINDS[group.kind] ?? group.kind} section`}
          announce={false}
          quiet
        />
      ))}
      {(check.duplicate_kinds ?? []).map((group) => (
        <Alert
          key={`${group.course_code}-${group.kind}`}
          tone="warning"
          title={`${group.course_code}: Multiple ${KINDS[group.kind] ?? group.kind} sections selected`}
          announce={false}
          quiet
        />
      ))}
      {(check.full_section_ids ?? []).length ? (
        <Alert
          title={`Reported full: ${(check.full_section_ids ?? []).join(', ')}`}
          tone="warning"
          quiet
          announce={false}
        />
      ) : null}
      {(check.unknown_capacity_section_ids ?? []).length ? (
        <Alert
          title={`Seat data unavailable: ${(check.unknown_capacity_section_ids ?? []).join(', ')}`}
          quiet
          announce={false}
        />
      ) : null}
      {(check.required_free_day_section_ids ?? []).length ? (
        <Alert
          title={`Required free day not met: ${(check.required_free_day_section_ids ?? []).join(', ')}`}
          tone="warning"
          quiet
          announce={false}
        />
      ) : null}
      {(check.unavailable_courses ?? []).length ? (
        <Alert
          title={`Unavailable courses: ${(check.unavailable_courses ?? []).join(', ')}`}
          quiet
          announce={false}
        />
      ) : null}
      {(check.eligibility ?? [])
        .filter((eligibility) => eligibility.complete !== false)
        .map((eligibility) => (
          <div key={eligibility.course_code}>
            <p className="font-medium">
              {eligibility.course_code}:{' '}
              {eligibility.eligible
                ? 'Eligible under available rules'
                : 'Not eligible under available rules'}
            </p>
            <ul className="text-xs">
              {eligibility.reasons?.map((reason) => (
                <li key={reason.code}>{reason.message}</li>
              ))}
            </ul>
          </div>
        ))}
      {unverifiedRules.length ? (
        <p className="text-xs text-[var(--color-fg-muted)]">
          Not verified: {unverifiedRules.join(', ')}.
        </p>
      ) : null}
    </section>
  )
}
