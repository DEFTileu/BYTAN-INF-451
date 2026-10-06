import { useId } from 'react'

import { ApiError } from '@/api/client'
import type { TranscriptCourseRead, TranscriptSemesterRead } from '@/api/generated'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import { useAccountQuery } from '@/features/auth/session'
import { TranscriptList } from '@/features/profile/TranscriptList'
import { useLiveTranscript } from '@/features/profile/useLiveTranscript'
import { useProfile } from '@/features/profile/useProfile'

export function TranscriptOverview() {
  const { data: account } = useAccountQuery()
  return account?.profile_source === 'sdu_platform' ? (
    <LiveTranscriptOverview />
  ) : (
    <LocalTranscriptOverview />
  )
}

function LocalTranscriptOverview() {
  const { data, isPending, error, refetch } = useProfile()
  const transcriptId = useId()
  const attempts = data?.completed ?? []

  return (
    <section aria-labelledby={transcriptId} className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={transcriptId} className="text-sm font-semibold text-[var(--color-fg)]">
          Completed courses
        </h2>
        {data ? (
          <p className="text-xs text-[var(--color-fg-muted)]">
            {data.passed_count} passed · {data.failed_count} not passed
          </p>
        ) : null}
      </div>
      <p className="sr-only" role="status">
        {isPending
          ? 'Loading your transcript'
          : error
            ? 'Your transcript could not be loaded'
            : `${attempts.length} completed courses on record`}
      </p>
      {data?.unknown_codes?.length ? (
        <Alert
          tone="warning"
          quiet
          title={`${data.unknown_codes.length} course${data.unknown_codes.length === 1 ? '' : 's'} could not be matched to this semester’s catalog`}
        >
          {data.unknown_codes.join(', ')} — these are listed below, but they are left out of your
          earned credits: BYTAN has no credit value for them and will not guess one.
        </Alert>
      ) : null}
      <TranscriptList
        attempts={attempts}
        isLoading={isPending}
        error={error}
        onRetry={() => void refetch()}
      />
    </section>
  )
}

function LiveTranscriptOverview() {
  const { data, isPending, error, refetch } = useLiveTranscript()
  const semesters = data?.semesters ?? []
  const hasTotals =
    data?.cumulative_gpa != null || data?.total_credits != null || data?.passed_credits != null

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-[var(--color-fg)]">Academic transcript</h2>
        <p className="text-xs leading-5 text-[var(--color-fg-muted)]">
          Course history is read live from SDU Platform. GPA and credit-unit totals appear only when
          supplied by SDU Platform; they are not verified as official registrar figures.
        </p>
      </div>
      <p className="sr-only" role="status">
        {isPending
          ? 'Loading your transcript'
          : error
            ? 'Your transcript could not be loaded'
            : `${semesters.length} semesters on record`}
      </p>
      {isPending ? (
        <div aria-busy="true" aria-label="Loading your transcript" className="space-y-4">
          {[0, 1].map((key) => (
            <div key={key} className="space-y-2">
              <Skeleton className="h-7 w-2/5" />
              <Skeleton className="h-14 w-full rounded-[var(--radius-md)]" />
              <Skeleton className="h-14 w-full rounded-[var(--radius-md)]" />
            </div>
          ))}
        </div>
      ) : error ? (
        <Alert
          tone="danger"
          title="Could not load your transcript"
          action={
            !(error instanceof ApiError) || error.retryable ? (
              <Button size="sm" variant="secondary" onClick={() => void refetch()}>
                Try again
              </Button>
            ) : undefined
          }
        >
          {error instanceof ApiError ? error.message : 'Something went wrong on our side.'}
        </Alert>
      ) : semesters.length === 0 ? (
        <EmptyState
          title="No transcript entries available"
          description="The live SDU transcript returned no course rows for this account. If your SDU portal shows courses, try again later."
        />
      ) : (
        <>
          {hasTotals ? (
            <dl className="grid grid-cols-2 gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)]/50 p-4 sm:grid-cols-3">
              {data?.cumulative_gpa != null ? (
                <Metric label="Platform cumulative GPA" value={formatGpa(data.cumulative_gpa)} />
              ) : null}
              {data?.total_credits != null ? (
                <Metric label="Platform total credit units" value={value(data.total_credits)} />
              ) : null}
              {data?.passed_credits != null ? (
                <Metric label="Platform passed credit units" value={value(data.passed_credits)} />
              ) : null}
            </dl>
          ) : null}
          {semesters.map((semester) => (
            <section
              key={semester.number}
              aria-label={`Semester ${semester.number}`}
              className="space-y-3"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--color-border)] pb-2">
                <h3 className="text-sm font-semibold text-[var(--color-fg)]">
                  Semester {semester.number}
                </h3>
                {semesterSummary(semester) ? (
                  <p className="text-xs text-[var(--color-fg-muted)]">
                    {semesterSummary(semester)}
                  </p>
                ) : null}
              </div>
              <ul className="divide-y divide-[var(--color-border)] rounded-[var(--radius-md)] border border-[var(--color-border)]">
                {semester.courses.map((course, index) => (
                  <li key={`${course.code}-${index}`} className="px-3 py-3 sm:px-4">
                    <CourseRow course={course} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-[var(--color-fg-muted)]">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums text-[var(--color-fg)]">{value}</dd>
    </div>
  )
}

function CourseRow({ course }: { course: TranscriptCourseRead }) {
  return (
    <article className="space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-sm font-medium text-[var(--color-fg)]">{course.title}</h4>
          <p className="font-mono text-xs text-[var(--color-fg-muted)]">{course.code}</p>
        </div>
        <span className="text-xs font-medium text-[var(--color-fg)]">
          {course.passed ? 'Passed' : 'Not passed'}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:grid-cols-5">
        <Metric label="Credits" value={value(course.credits)} />
        <Metric label="ECTS" value={value(course.ects)} />
        <Metric label="Grade %" value={value(course.grade_percent)} />
        <Metric label="Letter" value={course.letter_grade ?? 'Unknown'} />
        <Metric label="Grade point" value={course.grade_point ?? 'Unknown'} />
      </dl>
    </article>
  )
}

function value(number: number | null | undefined): string {
  return number == null ? 'Unknown' : String(number)
}

function formatGpa(gpa: number | null | undefined): string {
  return gpa == null ? 'Unknown' : gpa.toFixed(2)
}

function semesterSummary(semester: TranscriptSemesterRead): string {
  const parts: string[] = []
  if (semester.gpa != null) parts.push(`Platform GPA ${formatGpa(semester.gpa)}`)
  if (semester.passed_credits != null && semester.total_credits != null) {
    parts.push(`${semester.passed_credits} of ${semester.total_credits} credit units passed`)
  } else if (semester.passed_credits != null) {
    parts.push(`${semester.passed_credits} passed credit units`)
  } else if (semester.total_credits != null) {
    parts.push(`${semester.total_credits} total credit units`)
  }
  return parts.join(' · ')
}
