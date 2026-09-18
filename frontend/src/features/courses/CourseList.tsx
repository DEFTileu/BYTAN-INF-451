import type { CourseRead } from '@/api/generated'
import { ApiError } from '@/api/client'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import { CourseCard } from '@/features/courses/CourseCard'

/**
 * The reference implementation of the eight required states.
 *
 * Every list screen in BYTAN handles default, loading, empty and error the way this one does —
 * docs/design-system.md. Copy the shape, not the copy.
 */
export function CourseList({
  courses,
  isLoading,
  error,
  search,
  onRetry,
  onClearSearch,
}: {
  courses: CourseRead[]
  isLoading: boolean
  error: unknown
  search: string
  onRetry: () => void
  onClearSearch: () => void
}) {
  if (isLoading) {
    return (
      <div className="grid gap-3 sm:grid-cols-2" aria-busy="true" aria-label="Loading courses">
        {/* Skeletons match the card layout, so nothing jumps when the data arrives. */}
        {[0, 1, 2, 3].map((key) => (
          <Skeleton key={key} className="h-28" />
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
    <ul className="grid gap-3 sm:grid-cols-2">
      {courses.map((course) => (
        <li key={course.code}>
          <CourseCard course={course} />
        </li>
      ))}
    </ul>
  )
}
