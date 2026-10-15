import { ApiError } from '@/api/client'
import { EligibilityBadge } from '@/components/EligibilityBadge'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { useCourseEligibility } from '@/features/courses/useCourseEligibility'
import { CourseLockExplanation } from '@/features/courses/CourseLockExplanation'

export function CourseEligibility({ courseCode }: { courseCode: string }) {
  const { data, isPending, isFetching, error, refetch } = useCourseEligibility(courseCode)

  return (
    <section aria-label={`Eligibility for ${courseCode}`} className="space-y-2">
      <p className="sr-only" role="status">
        {isFetching
          ? `Checking eligibility for ${courseCode}`
          : error
            ? `Eligibility unavailable for ${courseCode}`
            : data
              ? `${courseCode}: ${data.complete === false ? 'Eligibility unknown' : data.eligible ? 'Eligible' : 'Locked'}`
              : ''}
      </p>
      {isPending || isFetching ? (
        <div aria-busy="true" aria-label={`Checking eligibility for ${courseCode}`}>
          <Skeleton className="h-5 w-24" />
          <Skeleton className="mt-2 h-4 w-3/4" />
        </div>
      ) : error ? (
        <Alert
          tone="warning"
          title="Eligibility unavailable"
          announce={false}
          action={
            !(error instanceof ApiError) || error.retryable ? (
              <Button
                variant="secondary"
                aria-label={`Retry eligibility for ${courseCode}`}
                onClick={() => void refetch()}
              >
                Try again
              </Button>
            ) : undefined
          }
        >
          {error instanceof ApiError ? error.message : 'Could not check this course. Try again.'}
        </Alert>
      ) : data ? (
        <>
          <EligibilityBadge eligible={data.eligible} complete={data.complete} />
          <CourseLockExplanation reasons={data.reasons ?? []} />
        </>
      ) : null}
    </section>
  )
}
