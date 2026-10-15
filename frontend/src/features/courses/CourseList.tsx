import type { ReactNode } from 'react'

import type { CourseListItemRead } from '@/api/generated'
import { ApiError } from '@/api/client'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import { CourseCard } from '@/features/courses/CourseCard'

/**
 * The reference implementation of the required UI states — docs/design-system.md.
 * Copy the shape, not the copy.
 */
export function CourseList({
  courses,
  isLoading,
  error,
  search,
  onRetry,
  onClearSearch,
  emptyState,
  showEligibility = false,
  renderSelectionControl,
}: {
  courses: CourseListItemRead[]
  isLoading: boolean
  error: unknown
  search: string
  onRetry: () => void
  onClearSearch: () => void
  /**
   * What to show when a filter combination matches nothing. Supplied by the screen, which owns the
   * filter state — this list must not re-derive which filters are on.
   */
  emptyState?: ReactNode
  showEligibility?: boolean
  renderSelectionControl?: (course: CourseListItemRead) => ReactNode
}) {
  if (isLoading) {
    return (
      <div
        className="grid items-start gap-3 md:grid-cols-2"
        aria-busy="true"
        aria-label="Loading courses"
      >
        {/* Skeletons match the card layout — header, divider, section rows — so nothing jumps
            when the data arrives. */}
        {[0, 1, 2, 3].map((key) => (
          <Card key={key} className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
            <div className="flex flex-col gap-2 border-t border-[var(--color-border)] pt-3">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          </Card>
        ))}
      </div>
    )
  }

  if (error) {
    const retryable = error instanceof ApiError ? error.retryable : true
    return (
      <Alert
        tone="danger"
        title="Could not load the course catalog"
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

  if (courses.length === 0) {
    if (emptyState) return <>{emptyState}</>
    return search ? (
      <EmptyState
        title={`No course matches “${search}”`}
        description="Search by course code (INF451) or by a word in the title."
        action={
          <Button size="sm" variant="secondary" onClick={onClearSearch}>
            Clear search
          </Button>
        }
      />
    ) : (
      <EmptyState
        title="No courses are listed for this semester yet"
        description="The catalog is imported from the SDU portal. Once it is loaded, courses appear here."
      />
    )
  }

  return (
    <ul className="grid items-start gap-3 md:grid-cols-2">
      {courses.map((course) => (
        <li key={course.code}>
          <CourseCard
            course={course}
            showEligibility={showEligibility}
            selectionControl={renderSelectionControl?.(course)}
          />
        </li>
      ))}
    </ul>
  )
}
