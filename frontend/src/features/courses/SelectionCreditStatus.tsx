import { ApiError } from '@/api/client'
import type { SelectionCreditSummaryRead } from '@/api/generated'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'

export function SelectionCreditStatus({
  summary,
  isChecking,
  error,
  onRetry,
}: {
  summary?: SelectionCreditSummaryRead
  isChecking: boolean
  error: unknown
  onRetry: () => void
}) {
  if (isChecking)
    return (
      <div role="status" aria-busy="true" className="space-y-2">
        <p>Checking selected credits…</p>
        <Skeleton className="h-5 w-48" />
      </div>
    )
  if (error || !summary) {
    const retryable = !(error instanceof ApiError) || error.retryable
    return (
      <Alert
        tone="danger"
        title="Could not check the credit limit"
        action={
          retryable ? (
            <Button variant="secondary" onClick={onRetry}>
              Try again
            </Button>
          ) : undefined
        }
      >
        {error instanceof ApiError
          ? error.message
          : 'The selection has not been assessed. Try again.'}
      </Alert>
    )
  }
  const title = summary.limit_exceeded
    ? 'Semester credit limit exceeded'
    : !summary.limit_known
      ? 'Semester credit limit unknown'
      : summary.complete
        ? 'Within semester credit limit'
        : 'Credit total incomplete'
  const tone = summary.limit_exceeded
    ? 'danger'
    : summary.complete && summary.limit_known
      ? 'success'
      : 'warning'
  return (
    <Alert tone={tone} title={title}>
      <p>
        {summary.complete ? 'Selected credits' : 'Known selected credits'}:{' '}
        {summary.selected_credits} · Semester limit:{' '}
        {summary.limit_known ? summary.credit_limit : 'not known'}
      </p>
      {summary.limit_exceeded ? (
        <p>
          Over the limit by {summary.exceeded_by} credits. Remove a course to check your selection
          again.
        </p>
      ) : null}
      {!summary.complete ? (
        <p>
          A complete credit check is unavailable. Unknown courses:{' '}
          {summary.unknown_course_codes.join(', ')}.
        </p>
      ) : null}
      {summary.reasons.length ? (
        <ul className="mt-2 space-y-1">
          {summary.reasons.map((reason, index) => (
            <li key={`${reason.code}-${index}`}>{reason.message}</li>
          ))}
        </ul>
      ) : null}
      <p className="mt-2">This credit check does not confirm course eligibility.</p>
    </Alert>
  )
}
