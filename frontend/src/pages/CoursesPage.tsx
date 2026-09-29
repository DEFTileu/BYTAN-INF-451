import { Search } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'

import { CourseList } from '@/features/courses/CourseList'
import { useCourses } from '@/features/courses/useCourses'

/**
 * The semester's catalog. The search term lives in the URL so it survives a reload or a shared
 * link.
 */
export function CoursesPage() {
  const [params, setParams] = useSearchParams()
  const search = params.get('search') ?? ''

  const { data, isPending, error, refetch } = useCourses({ search })

  const setSearch = (value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set('search', value)
    else next.delete('search')
    setParams(next, { replace: true })
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold text-[var(--color-fg)]">Course catalog</h1>
        <p className="text-[var(--color-fg-muted)]">
          Everything offered this semester, with lecture and practice times and free seats.
        </p>
        <p className="text-sm text-[var(--color-fg-muted)]">
          Eligibility uses the demo student shown in your profile, checking each course separately.
        </p>
      </header>

      <div className="relative max-w-md">
        <label htmlFor="course-search" className="sr-only">
          Search courses by code or title
        </label>
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--color-fg-subtle)]"
          aria-hidden="true"
        />
        <input
          id="course-search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="INF451, or “databases”"
          className="h-11 w-full rounded-[var(--radius-sm)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] pl-9 pr-3 text-base text-[var(--color-fg)] placeholder:text-[var(--color-fg-subtle)]"
        />
      </div>

      {/* Announce the result count once loading settles. */}
      <p className="sr-only" role="status">
        {isPending ? 'Loading courses' : `${data?.total ?? 0} courses found`}
      </p>

      <CourseList
        showEligibility
        courses={data?.items ?? []}
        isLoading={isPending}
        error={error}
        search={search}
        onRetry={() => void refetch()}
        onClearSearch={() => setSearch('')}
      />
    </div>
  )
}
