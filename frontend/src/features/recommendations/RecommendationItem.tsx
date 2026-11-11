import type { CourseDetailRead, RecommendationRead } from '@/api/generated'
import { ApiError } from '@/api/client'
import { EligibilityBadge } from '@/components/EligibilityBadge'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { CourseLockExplanation } from '@/features/courses/CourseLockExplanation'
import { useCourse } from '@/features/courses/useCourse'
import { recommendationCopy as copy } from '@/features/recommendations/recommendationCopy'

export interface RecommendationItemProps {
  item: RecommendationRead
  rank: number
  total: number
  isSelected: boolean
  onAdd: (course: CourseDetailRead) => void
  onRemove: (code: string) => void
}

export function RecommendationItem({
  item,
  rank,
  total,
  isSelected,
  onAdd,
  onRemove,
}: RecommendationItemProps) {
  const code = item.course_code
  const course = useCourse(code)
  const lockReasons = item.eligible ? [] : (item.eligibility?.reasons ?? [])
  const lookupFailed = course.isError
  const retryable = !(course.error instanceof ApiError) || course.error.retryable
  const { data } = course

  return (
    // The md columns are the spec's: rank 2rem, course 1fr, credits 5rem, eligibility 7rem,
    // action 11rem, so credits and verdicts align down the list.
    <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 gap-y-2 py-4 first:pt-0 last:pb-0 md:grid-cols-[2rem_minmax(0,1fr)_5rem_7rem_11rem]">
      <span className="sr-only">{copy.rank(rank, total)}</span>
      <span
        aria-hidden="true"
        className="flex size-8 items-center justify-center rounded-full border border-[var(--color-border-strong)] text-sm font-medium tabular-nums text-[var(--color-fg)]"
      >
        {rank}
      </span>

      <div className="min-w-0 break-words">
        <p className="font-mono text-sm text-[var(--color-fg-muted)]">{code}</p>
        {course.isPending ? (
          <Skeleton className="mt-1 h-5 w-40 max-w-full" />
        ) : (
          <h3 className="font-medium text-[var(--color-fg)]">
            {data ? data.title : copy.titleMissing}
          </h3>
        )}
        {isSelected ? <Badge className="mt-1">{copy.selected}</Badge> : null}
      </div>

      <div className="col-start-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm md:contents">
        <p className="text-[var(--color-fg-muted)] md:self-center">
          {data ? copy.credits(data.credits) : course.isPending ? '' : copy.creditsMissing}
        </p>
        <div className="md:self-center">
          <EligibilityBadge
            eligible={item.eligible}
            complete={item.eligibility?.complete ?? true}
          />
        </div>
      </div>

      {item.reasons.length > 0 ? (
        <ul
          aria-label={copy.reasonsLabel(code)}
          className="col-span-full list-disc space-y-1 pl-5 text-sm text-[var(--color-fg)] md:col-span-4 md:col-start-2"
        >
          {item.reasons.map((reason, index) => (
            <li key={`${index}-${reason}`}>{reason}</li>
          ))}
        </ul>
      ) : null}

      {lockReasons.length > 0 ? (
        <div className="col-span-full md:col-span-4 md:col-start-2">
          <CourseLockExplanation reasons={lockReasons} />
        </div>
      ) : null}

      <div className="col-span-full space-y-1 md:col-span-1 md:col-start-5 md:row-start-1">
        {isSelected ? (
          <Button
            variant="secondary"
            className="w-full"
            aria-label={copy.removeLabel(code)}
            onClick={() => onRemove(code)}
          >
            {copy.remove}
          </Button>
        ) : (
          <Button
            variant="secondary"
            className="w-full"
            aria-label={copy.addLabel(code)}
            disabled={!data}
            onClick={() => {
              if (data) onAdd(data)
            }}
          >
            {copy.add}
          </Button>
        )}
        {!isSelected && course.isPending ? (
          <p className="text-sm text-[var(--color-fg-muted)]">{copy.addLoading}</p>
        ) : null}
        {!isSelected && lookupFailed ? (
          <div className="space-y-1">
            <p className="text-sm text-[var(--color-fg-muted)]">{copy.addFailed}</p>
            {retryable ? (
              <Button
                variant="ghost"
                aria-label={copy.retryDetails(code)}
                onClick={() => void course.refetch()}
              >
                {copy.retry}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  )
}
