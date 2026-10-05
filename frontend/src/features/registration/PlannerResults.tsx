import { CircleAlert } from 'lucide-react'

import { EligibilityBadge } from '@/components/EligibilityBadge'
import { ReasonList } from '@/components/ReasonList'
import { Alert } from '@/components/ui/Alert'
import { Skeleton } from '@/components/ui/Skeleton'
import { RequestError } from '@/features/registration/RequestError'
import type { RegistrationPlanner } from '@/features/registration/useRegistrationPlanner'
import { sectionMeetings } from '@/features/schedule/types'

export function PlannerResults({ planner }: { planner: RegistrationPlanner }) {
  if (!planner.submitted) return null
  const { eligibility, timetable } = planner
  const built = !timetable.isFetching && !timetable.error ? timetable.data : undefined
  const candidates = built?.timetables ?? []
  const limited = built?.search_complete === false || built?.search_limit_reached === true
  return (
    <div className="space-y-5">
      <section aria-labelledby="academic-heading" className="space-y-3">
        <h2 id="academic-heading" className="text-base font-semibold">
          Academic checks
        </h2>
        {eligibility.isFetching ? (
          <div aria-busy="true" aria-label="Checking academic rules">
            <Skeleton className="h-20 w-full" />
          </div>
        ) : eligibility.error ? (
          <RequestError
            title="Academic checks unavailable"
            error={eligibility.error}
            onRetry={() => void eligibility.refetch()}
          />
        ) : eligibility.data ? (
          <ul className="space-y-3">
            {eligibility.data.results.map((result) => (
              <li key={result.course_code} className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm">{result.course_code}</strong>
                  <EligibilityBadge eligible={result.eligible} complete={result.complete} />
                </div>
                <ReasonList reasons={result.reasons ?? []} />
              </li>
            ))}
          </ul>
        ) : null}
      </section>
      <section aria-labelledby="timetable-results-heading" className="space-y-3">
        <h2 id="timetable-results-heading" className="text-base font-semibold">
          Timetable options
        </h2>
        <p className="text-xs text-[var(--color-fg-muted)]">
          Timetable feasibility checks meeting times and available sections. Academic eligibility is
          checked separately. Review both before registering in SDU.
        </p>
        {timetable.isFetching ? (
          <div aria-busy="true" aria-label="Building timetable options">
            <Skeleton className="h-24 w-full" />
          </div>
        ) : timetable.error ? (
          <RequestError
            title="Could not build timetables"
            error={timetable.error}
            onRetry={() => void timetable.refetch()}
          />
        ) : built ? (
          <>
            {limited ? (
              <Alert tone="warning" title="Search limit reached" announce={false}>
                {candidates.length
                  ? 'These returned timetables are feasible, but the search stopped before proving the best ranking.'
                  : 'The search stopped before finding a timetable. This does not prove that no timetable exists.'}
              </Alert>
            ) : null}
            {candidates.length ? (
              <fieldset className="space-y-3">
                <legend className="mb-2 text-sm font-medium">Choose a timetable to view</legend>
                {candidates.map((candidate, index) => (
                  <div
                    key={index}
                    className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-3"
                  >
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
                      <input
                        type="radio"
                        name="timetable-option"
                        checked={planner.variant === index}
                        onChange={() => planner.setVariant(index)}
                        className="size-5 accent-[var(--color-primary)]"
                      />
                      Option {index + 1} · {candidate.sections.length} sections · score{' '}
                      {candidate.score}
                    </label>
                    {candidate.scores?.length ? (
                      <ul className="mb-2 space-y-1 text-xs text-[var(--color-fg-muted)]">
                        {candidate.scores.map((score, scoreIndex) => (
                          <li key={scoreIndex}>{score.detail}</li>
                        ))}
                      </ul>
                    ) : null}
                    <ul className="space-y-2 text-xs">
                      {candidate.sections.map((section) => (
                        <li key={section.id}>
                          <p className="font-medium">
                            {section.course_code} · {section.kind} {section.number} ·{' '}
                            {section.instructor ?? 'Instructor not provided'} · {section.free_seats}{' '}
                            free seats
                          </p>
                          {(section.slots?.length ?? 0) > 0 ? (
                            <ul className="mt-1 text-[var(--color-fg-muted)]">
                              {sectionMeetings(section).map((meeting, meetingIndex) => (
                                <li key={meetingIndex}>{meeting}</li>
                              ))}
                            </ul>
                          ) : (
                            <p>Meeting times unavailable.</p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </fieldset>
            ) : !limited ? (
              <p className="flex items-start gap-2 text-sm">
                <CircleAlert
                  aria-hidden="true"
                  className="size-5 shrink-0 text-[var(--color-warning)]"
                />
                No feasible timetable was found for these courses and the current constraints.
              </p>
            ) : null}
            {built.unavailable_courses?.length ? (
              <p className="text-sm">
                Unavailable courses: {built.unavailable_courses.join(', ')}. Review their offered
                sections and current constraints.
              </p>
            ) : null}
            {built.blocking_pairs?.length ? (
              <ul className="space-y-2 text-sm">
                {built.blocking_pairs.map((pair, index) => (
                  <li key={index} className="flex items-start gap-2">
                    <CircleAlert
                      aria-hidden="true"
                      className="size-4 shrink-0 text-[var(--color-danger)]"
                    />
                    <span>{pair.explanation}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
      </section>
      <p role="status" className="sr-only">
        {planner.busy
          ? 'Checking academic rules and building timetable options.'
          : `${eligibility.error ? 'Academic checks failed.' : eligibility.data?.results.some((result) => result.complete === false) ? 'Academic checks need data.' : eligibility.data ? 'Academic checks returned.' : ''} ${timetable.error ? 'Timetable search failed.' : built ? `${candidates.length} timetable options returned.${limited ? ' Search limit reached.' : ''}` : ''}`}
      </p>
    </div>
  )
}
