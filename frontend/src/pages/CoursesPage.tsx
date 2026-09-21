import { Search } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'

import { CourseList } from '@/features/courses/CourseList'
import { useCourses } from '@/features/courses/useCourses'

/**
 * The semester's catalog.
 *
 * The search term lives in the URL, not in component state: a student who filters and shares the
 * link, or reloads, expects the filter to still be there.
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
          Everything offered this semester. Open a course to see its sections and what it requires.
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

      {/* Announce the result count to a screen reader once loading settles. */}
      <p className="sr-only" role="status">
        {isPending ? 'Loading courses' : `${data?.total ?? 0} courses found`}
      </p>

      <CourseList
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
