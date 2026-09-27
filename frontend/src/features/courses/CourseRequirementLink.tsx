import { Link, useSearchParams } from 'react-router-dom'

import { ApiError } from '@/api/client'
import { Button } from '@/components/ui/Button'
import { useCourse } from '@/features/courses/useCourse'

export function CourseRequirementLink({ code }: { code: string }) {
  const [params] = useSearchParams()
  const { data, isPending, error, refetch } = useCourse(code)
  const next = new URLSearchParams(params)
  next.set('search', code)
  const title = isPending
    ? 'Loading title…'
    : error instanceof ApiError && error.status === 404
      ? 'Course not found in catalog'
      : error || !data
        ? 'Title unavailable'
        : data.title

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Link
        to={`/courses?${next.toString()}`}
        className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-[var(--radius-sm)] py-2 text-sm text-[var(--color-primary)] underline underline-offset-4"
      >
        <span className="break-words">
          <span className="font-mono">{code}</span> — {title}
        </span>
      </Link>
      {error && (!(error instanceof ApiError) || error.retryable) ? (
        <Button
          variant="secondary"
          aria-label={`Retry title for ${code}`}
          onClick={() => void refetch()}
        >
          Retry title
        </Button>
      ) : null}
      <span className="sr-only" role="status">
        {`${code}: ${title}`}
      </span>
    </li>
  )
}
