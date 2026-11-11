import { ArrowLeft, Search } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import type { CourseDetailRead, CourseListItemRead } from '@/api/generated'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { BrandMark } from '@/components/ui/BrandMark'
import { Button } from '@/components/ui/Button'
import { buttonClassName } from '@/components/ui/buttonVariants'
import { EmptyState } from '@/components/ui/EmptyState'
import { ActiveFilterChips } from '@/features/courses/ActiveFilterChips'
import {
  activeFilterChips,
  describeFilters,
  joinPhrases,
  type CatalogFilterKey,
} from '@/features/courses/catalogFilters'
import { CourseFilterBar } from '@/features/courses/CourseFilterBar'
import { CourseList } from '@/features/courses/CourseList'
import { SelectionPanel } from '@/features/courses/SelectionPanel'
import { useCatalogFilters } from '@/features/courses/useCatalogFilters'
import { useCourseCatalog, useCourses } from '@/features/courses/useCourses'
import { useSelectionCredits } from '@/features/courses/useSelectionCredits'
import { RecommendationList } from '@/features/recommendations/RecommendationList'
import { DEFAULT_AUTHENTICATED_PATH } from '@/routes/paths'

function courseCount(value: number): string {
  return `${value} ${value === 1 ? 'course' : 'courses'}`
}

function CatalogFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <span className="flex items-center gap-2 font-semibold text-[var(--color-fg)]">
            <BrandMark />
            BYTAN
          </span>
          <Link
            to={DEFAULT_AUTHENTICATED_PATH}
            className={buttonClassName({ variant: 'ghost', size: 'sm' })}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to the assistant
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </div>
  )
}

/**
 * The semester's catalog. The search term and the three filters live in the URL, so a reload or a
 * shared link restores the whole combination.
 *
 * The server does the filtering and returns the intersection; nothing here narrows the list.
 */
export function CoursesPage() {
  const { search, setSearch, filters, ignoredParams, setFilter, clearFilters } = useCatalogFilters()

  const filterBarRef = useRef<HTMLDivElement>(null)

  const [selected, setSelected] = useState<CourseListItemRead[]>([])
  const creditCheck = useSelectionCredits(selected.map((course) => course.code))
  const removeCourse = (code: string) =>
    setSelected((courses) => courses.filter((course) => course.code !== code))
  const addCourse = (course: CourseListItemRead) =>
    setSelected((courses) =>
      courses.some((item) => item.code === course.code) ? courses : [...courses, course],
    )

  // Only a complete check with a known limit yields a figure; anything else leaves the ranking
  // without a budget instead of guessing one. The query is keyed by the selection, so `data` is
  // always this selection's: a background refetch keeps it rather than unmounting the offer.
  const summary = creditCheck.data?.credit_summary
  const remainingCredits =
    summary &&
    !creditCheck.isError &&
    summary.limit_known &&
    summary.complete &&
    summary.credit_limit != null
      ? Math.max(0, summary.credit_limit - summary.selected_credits)
      : undefined

  // Option lists come from a second, unfiltered query rather than from the filtered response:
  // derived from the filtered list, the selected option would vanish from its own dropdown and the
  // filter would be unrecoverable.
  //
  // TODO: this reads only the first page of the catalog, so with more courses than that page holds
  // the option lists truncate and the "of N" denominator is short. Needs a facets endpoint on the
  // backend (distinct departments and credit values, plus the catalog total), or paging this query.
  // The filters themselves are unaffected — the server, not this list, decides what matches.
  const facets = useCourses()

  const departments = useMemo(() => {
    const names = new Set<string>()
    for (const course of facets.data?.items ?? [])
      if (course.department) names.add(course.department)
    return [...names].sort((a, b) => a.localeCompare(b))
  }, [facets.data])

  const creditValues = useMemo(() => {
    const values = new Set<number>()
    for (const course of facets.data?.items ?? []) values.add(course.credits)
    return [...values].sort((a, b) => a - b)
  }, [facets.data])

  // A department the option list does not carry is still sent: the option list is only the first
  // page of the catalog, so it is not evidence that the value is wrong. `withSelected` keeps it
  // selectable, and a value that really matches nothing lands in the empty state, which explains
  // itself and offers a way out.
  const catalog = useCourseCatalog({ search, ...filters })
  const { isPending, refetch } = catalog
  const error = catalog.isFetchNextPageError ? null : catalog.error
  const items = useMemo(
    () => catalog.data?.pages.flatMap((page) => page.items) ?? [],
    [catalog.data],
  )

  const chips = activeFilterChips(filters)
  const total = catalog.data?.pages[0]?.total ?? 0
  const hasMore = catalog.hasNextPage
  const catalogTotal = facets.data?.total
  const matchLabel =
    chips.length > 0 && catalogTotal != null
      ? `${total} of ${courseCount(catalogTotal)}`
      : courseCount(total)
  const countLabel = items.length < total ? `Showing ${items.length} of ${matchLabel}` : matchLabel

  const barDisabledReason = error
    ? 'Filters are unavailable while the catalog cannot be loaded.'
    : facets.isPending
      ? 'Loading filter options…'
      : undefined
  const optionsDisabledReason =
    !barDisabledReason && facets.isError
      ? 'Program and credit options could not be loaded.'
      : undefined

  // Silent while pending and on failure: the list itself reports the error, and a count of zero
  // read out over a failed request would be a lie.
  const announcement =
    isPending || error
      ? ''
      : total === 0 && chips.length > 0
        ? 'No course matches these filters.'
        : chips.length > 0
          ? `${countLabel}. Filters: ${describeFilters(filters)}.`
          : countLabel

  /**
   * A chip removes itself from the document when it is used, and "Clear all filters" takes the
   * whole group with it — without this, focus would fall to `<body>`. It lands on the control for
   * the filter just removed, or on whatever the bar offers first when that control is collapsed
   * away or disabled, or on the bar itself when every control in it is disabled.
   *
   * Every step excludes disabled controls: `focus()` on one is a no-op, which would leave focus on
   * the chip that is about to unmount — the very outcome this exists to prevent.
   */
  const focusFilterControl = (key?: CatalogFilterKey) => {
    const bar = filterBarRef.current
    if (!bar) return
    const target =
      (key ? bar.querySelector<HTMLElement>(`#filter-${key}:not([disabled])`) : null) ??
      bar.querySelector<HTMLElement>('select:not([disabled]), button:not([disabled])') ??
      bar
    target.focus()
  }

  return (
    <CatalogFrame>
      <div className="space-y-6">
        <header className="space-y-1">
          <h1 className="text-2xl font-semibold text-[var(--color-fg)]">Course catalog</h1>
          <p className="text-[var(--color-fg-muted)]">
            Everything offered this semester, with lecture and practice times and free seats.
          </p>
          <p className="text-sm text-[var(--color-fg-muted)]">
            Eligibility is checked against the current student record, one course at a time.
          </p>
        </header>

        <RecommendationList
          selectedCodes={new Set(selected.map((course) => course.code))}
          remainingCredits={remainingCredits}
          creditsPending={selected.length > 0 && (creditCheck.isPending || creditCheck.isError)}
          onAdd={(course: CourseDetailRead) =>
            addCourse({ ...course, sections: course.sections ?? [] })
          }
          onRemove={removeCourse}
        />

        <SelectionPanel
          courses={selected}
          summary={summary}
          isChecking={creditCheck.isFetching || creditCheck.isPending}
          error={creditCheck.error}
          onRemove={removeCourse}
          onClear={() => setSelected([])}
          onRetry={() => void creditCheck.refetch()}
        />

        <div className="space-y-4">
          {ignoredParams.length > 0 ? (
            <Alert tone="warning" title="Part of that link was ignored">
              {`The ${joinPhrases(ignoredParams.map((label) => label.toLowerCase()))} ${
                ignoredParams.length === 1 ? 'value in this link was' : 'values in this link were'
              } not recognised, so that filter is off. Everything else in the link still applies.`}
            </Alert>
          ) : null}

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

          <CourseFilterBar
            containerRef={filterBarRef}
            filters={filters}
            departments={departments}
            creditValues={creditValues}
            onFilterChange={setFilter}
            disabledReason={barDisabledReason}
            optionsDisabledReason={optionsDisabledReason}
            defaultExpanded={chips.length > 0}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <ActiveFilterChips
              chips={chips}
              onRemove={(key) => {
                setFilter(key, undefined)
                focusFilterControl(key)
              }}
              onClearAll={() => {
                clearFilters()
                focusFilterControl()
              }}
            />
            {!isPending && !error ? (
              <p className="text-sm text-[var(--color-fg-muted)]">{countLabel}</p>
            ) : null}
          </div>
        </div>

        {/* Announce the settled combination and its count once, never mid-request. Named, because
          each course card carries its own status region. */}
        <p className="sr-only" role="status" aria-label="Catalog results">
          {announcement}
        </p>

        <CourseList
          showEligibility
          courses={items}
          isLoading={isPending}
          error={error}
          search={search}
          onRetry={() => void refetch()}
          onClearSearch={() => setSearch('')}
          renderSelectionControl={(course) => {
            const isSelected = selected.some((item) => item.code === course.code)
            return (
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="secondary"
                  aria-label={`${isSelected ? 'Remove' : 'Add'} ${course.code} ${isSelected ? 'from' : 'to'} selection`}
                  onClick={() => (isSelected ? removeCourse(course.code) : addCourse(course))}
                >
                  {isSelected ? 'Remove from selection' : 'Add to selection'}
                </Button>
                {isSelected ? <Badge>Selected</Badge> : null}
              </div>
            )
          }}
          emptyState={
            chips.length > 0 ? (
              <EmptyState
                title="No course matches these filters"
                description={`Nothing in the catalog matches ${describeFilters(filters, search)}. Remove a filter to see more courses.`}
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button size="sm" variant="secondary" onClick={clearFilters}>
                      Clear all filters
                    </Button>
                    {search ? (
                      <Button size="sm" variant="ghost" onClick={() => setSearch('')}>
                        Clear search
                      </Button>
                    ) : null}
                  </div>
                }
              />
            ) : undefined
          }
        />

        {hasMore || catalog.isFetchNextPageError ? (
          <div className="flex flex-col items-center gap-2">
            {catalog.isFetchNextPageError ? (
              <Alert tone="danger" title="The next courses could not be loaded">
                The courses already shown are unchanged. Try again.
              </Alert>
            ) : null}
            <Button
              variant="secondary"
              onClick={() => void catalog.fetchNextPage()}
              disabled={catalog.isFetchingNextPage}
            >
              {catalog.isFetchingNextPage
                ? 'Loading more courses…'
                : catalog.isFetchNextPageError
                  ? 'Retry loading more courses'
                  : 'Load more courses'}
            </Button>
          </div>
        ) : null}
      </div>
    </CatalogFrame>
  )
}
