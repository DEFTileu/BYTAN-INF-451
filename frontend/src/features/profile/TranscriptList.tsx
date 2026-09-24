import type { CompletedCourseRead } from '@/api/generated'
import { ApiError } from '@/api/client'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'

/**
 * Every attempted course with its grade and outcome.
 *
 * A list of stacked rows rather than a table: the mobile layout drops table semantics anyway
 * (docs/design/student-profile.md), so the structure a screen reader gets is the same at both
 * sizes. Pass/fail is carried by its own words, never by colour alone (WCAG 1.4.1).
 */
export function TranscriptList({
  attempts,
  isLoading,
  error,
  onRetry,
}: {
  attempts: CompletedCourseRead[]
  isLoading: boolean
  error: unknown
  onRetry: () => void
}) {
  if (isLoading) {
    return (
      <div className="space-y-2" aria-busy="true" aria-label="Loading your transcript">
        {/* Shaped like the rows that are coming, so nothing shifts on arrival. */}
        {[0, 1, 2, 3].map((key) => (
          <Skeleton key={key} className="h-[4.5rem] rounded-2xl" />
        ))}
      </div>
    )
  }

  if (error) {
    const retryable = error instanceof ApiError ? error.retryable : true
    return (
      <Alert
        tone="danger"
        title="Could not load your profile"
        action={
          retryable ? (
            <Button size="sm" variant="secondary" onClick={onRetry}>
              Try again
            </Button>
          ) : undefined
        }
      >
        {error instanceof ApiError ? error.message : 'Something went wrong on our side.'}
      </Alert>
    )
  }

  if (attempts.length === 0) {
    return (
      <EmptyState
        title="No completed courses on record yet"
        description="Your transcript is imported from the SDU portal. Courses appear here with their grades once that import runs."
      />
    )
  }

  return (
    <ul className="space-y-2">
      {/* Keyed by position: a retake repeats the same code, and nothing here reorders or is
          removed — the list is read-only and arrives already sorted by the API. */}
      {attempts.map((attempt, index) => (
        <li key={`${attempt.code}-${index}`}>
          <TranscriptRow attempt={attempt} />
        </li>
      ))}
    </ul>
  )
}

function TranscriptRow({ attempt }: { attempt: CompletedCourseRead }) {
  return (
    <article className="workspace-panel flex items-center gap-3 p-3 sm:gap-4 sm:p-4">
      {/* The grade is the first thing a student looks for, so it gets its own fixed-width slot and
          the rows line up into a scannable column instead of trailing the title. */}
      <span
        aria-hidden="true"
        className={
          attempt.passed
            ? 'grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--color-success-bg)] text-base font-semibold text-[var(--color-success)]'
            : 'grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--color-danger-bg)] text-base font-semibold text-[var(--color-danger)]'
        }
      >
        {attempt.grade ?? '—'}
      </span>

      <div className="min-w-0 flex-1">
        <h3 className="truncate text-sm font-semibold text-[var(--color-fg)]">
          {attempt.title ?? 'Not in this semester’s catalog'}
        </h3>
        <dl className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--color-fg-muted)]">
          <dt className="sr-only">Course code</dt>
          <dd className="font-mono">{attempt.code}</dd>

          <dt className="sr-only">Grade</dt>
          <dd>Grade {attempt.grade ?? 'not reported'}</dd>

          <dt className="sr-only">Credits</dt>
          {/* A failed attempt still shows the course's weight, marked as not counted — otherwise a
              bare "6 credits" next to an F reads as if those credits were banked. A null credit
              value is a different fact from a zero one and must not be shown as a number. */}
          <dd>
            {attempt.credits == null
              ? 'Credits unknown'
              : `${attempt.credits} credits${attempt.passed ? '' : ' (not earned)'}`}
          </dd>
        </dl>
      </div>

      <Badge tone={attempt.passed ? 'success' : 'danger'} className="shrink-0">
        {attempt.passed ? 'Passed' : 'Not passed'}
      </Badge>
    </article>
  )
}
