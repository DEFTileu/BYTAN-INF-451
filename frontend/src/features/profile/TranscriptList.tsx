import { Check, X } from 'lucide-react'

import type { CompletedCourseRead } from '@/api/generated'
import { ApiError } from '@/api/client'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import { cn } from '@/lib/cn'

/**
 * Every attempted course with its grade and outcome.
 *
 * A list of stacked rows rather than a table: the mobile layout drops table semantics anyway
 * (docs/design/student-profile.md), so the structure a screen reader gets is the same at both
 * sizes. Pass/fail is carried by a check or a cross *and* its words (the words are visually hidden
 * on a pass, where the tick is unambiguous; a fail says it out loud) — never by colour alone
 * (WCAG 1.4.1).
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
      <div
        className="divide-y divide-[var(--color-border)] rounded-[var(--radius-md)] border border-[var(--color-border)]"
        aria-busy="true"
        aria-label="Loading your transcript"
      >
        {/* Shaped like the rows that are coming, so nothing shifts on arrival. */}
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className="flex items-center gap-3 px-3 py-2.5">
            <Skeleton className="size-9 rounded-[var(--radius-sm)]" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-2/5" />
              <Skeleton className="h-3 w-3/5" />
            </div>
          </div>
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
    <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)]">
      {/* Column labels for sighted readers only: each row already names its own fields. */}
      <div
        aria-hidden="true"
        className={cn(
          ROW_GRID,
          'border-b border-[var(--color-border)] bg-[var(--color-surface-muted)]/50 py-2 text-xs font-medium text-[var(--color-fg-muted)]',
        )}
      >
        <span>Grade</span>
        <span>Course</span>
        <span className="text-right">Result</span>
      </div>
      <ul className="divide-y divide-[var(--color-border)]">
        {/* Keyed by position: a retake repeats the same code, and nothing here reorders or is
            removed — the list is read-only and arrives already sorted by the API. */}
        {attempts.map((attempt, index) => (
          <li key={`${attempt.code}-${index}`}>
            <TranscriptRow attempt={attempt} />
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Grade · course · result. Credits ride under the course title with its code rather than taking a
 * column: in a 30rem pane a credits column left the titles truncated to a word and a half.
 */
const ROW_GRID =
  'grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-3 px-3 sm:gap-x-4 sm:px-4'

function TranscriptRow({ attempt }: { attempt: CompletedCourseRead }) {
  const credits =
    attempt.credits == null
      ? 'Credits unknown'
      : `${attempt.credits} credits${attempt.passed ? '' : ' (not earned)'}`

  return (
    <article className={cn(ROW_GRID, 'py-2.5')}>
      {/* The grade is the first thing a student looks for, so it gets its own fixed-width column
          and the grades line up into a scannable strip. */}
      <span
        aria-hidden="true"
        className={cn(
          'grid h-7 w-10 place-items-center rounded-[var(--radius-sm)] text-sm font-semibold tabular-nums',
          attempt.passed
            ? 'bg-[var(--color-surface-muted)] text-[var(--color-fg)]'
            : 'bg-[var(--color-danger-bg)] text-[var(--color-danger)]',
        )}
      >
        {attempt.grade ?? '—'}
      </span>

      <div className="min-w-0">
        <h3 className="text-sm font-medium text-pretty text-[var(--color-fg)]">
          {attempt.title ?? 'Not in this semester’s catalog'}
        </h3>
        <dl className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--color-fg-muted)]">
          <dt className="sr-only">Course code</dt>
          <dd className="font-mono">{attempt.code}</dd>

          {/* The grade chip is decorative; this is the grade a screen reader gets. */}
          <dt className="sr-only">Grade</dt>
          <dd className="sr-only">Grade {attempt.grade ?? 'not reported'}</dd>

          {/* A failed attempt still shows the course's weight, marked as not counted — otherwise a
              bare "6 credits" next to an F reads as if those credits were banked. A null credit
              value is a different fact from a zero one and must not be shown as a number. */}
          <dt className="sr-only">Credits</dt>
          <dd className="before:mr-2 before:content-['·']">{credits}</dd>
        </dl>
      </div>

      <p
        className={cn(
          'flex items-center justify-end gap-1 text-xs font-medium',
          attempt.passed ? 'text-[var(--color-success)]' : 'text-[var(--color-danger)]',
        )}
      >
        {attempt.passed ? (
          <>
            <Check className="size-4" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Passed</span>
          </>
        ) : (
          <>
            <X className="size-4" aria-hidden="true" />
            <span>Not passed</span>
          </>
        )}
      </p>
    </article>
  )
}
