import { useRef } from 'react'
import type { CourseListItemRead, SelectionCreditSummaryRead } from '@/api/generated'
import { Button } from '@/components/ui/Button'
import { SelectionCreditStatus } from '@/features/courses/SelectionCreditStatus'

export function SelectionPanel({
  courses,
  summary,
  isChecking,
  error,
  onRemove,
  onClear,
  onRetry,
}: {
  courses: CourseListItemRead[]
  summary?: SelectionCreditSummaryRead
  isChecking: boolean
  error: unknown
  onRemove: (code: string) => void
  onClear: () => void
  onRetry: () => void
}) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const removeRefs = useRef(new Map<string, HTMLLIElement>())
  const remove = (code: string, index: number) => {
    const next = courses[index + 1] ?? courses[index - 1]
    if (next) removeRefs.current.get(next.code)?.querySelector('button')?.focus()
    else headingRef.current?.focus()
    onRemove(code)
  }
  return (
    <section
      aria-labelledby="selection-heading"
      className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-border)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="selection-heading"
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-semibold focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
        >
          Your selection ({courses.length})
        </h2>
        {courses.length ? (
          <Button
            variant="secondary"
            onClick={() => {
              headingRef.current?.focus()
              onClear()
            }}
          >
            Clear selection
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-[var(--color-fg-muted)]">
        This selection is for planning only. The credit total is advisory, does not confirm
        eligibility and registers nothing. Selections are kept while you browse this page.
      </p>
      {courses.length ? (
        <>
          <ul className="divide-y divide-[var(--color-border)]">
            {courses.map((course, index) => (
              <li
                key={course.code}
                ref={(element) => {
                  if (element) removeRefs.current.set(course.code, element)
                  else removeRefs.current.delete(course.code)
                }}
                className="flex flex-wrap items-center justify-between gap-3 py-2"
              >
                <span className="min-w-0 break-words">
                  {course.code} · {course.title}
                </span>
                <Button
                  variant="secondary"
                  aria-label={`Remove ${course.code} from selection`}
                  onClick={() => remove(course.code, index)}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
          <SelectionCreditStatus
            summary={summary}
            isChecking={isChecking}
            error={error}
            onRetry={onRetry}
          />
        </>
      ) : (
        <p role="status">No courses selected. Add courses to check your semester credit limit.</p>
      )}
    </section>
  )
}
