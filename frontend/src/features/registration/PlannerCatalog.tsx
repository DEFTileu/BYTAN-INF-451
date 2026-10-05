import { useState, type FormEvent } from 'react'

import type { CourseListItemRead } from '@/api/generated'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Skeleton } from '@/components/ui/Skeleton'
import { RequestError } from '@/features/registration/RequestError'
import type { RegistrationPlanner } from '@/features/registration/useRegistrationPlanner'
import { sectionMeetings } from '@/features/schedule/types'

export function PlannerCatalog({ planner }: { planner: RegistrationPlanner }) {
  const [draft, setDraft] = useState('')
  const { catalog, selected } = planner
  function search(event: FormEvent) {
    event.preventDefault()
    planner.setSearch(draft.trim())
  }
  return (
    <section aria-labelledby="catalog-heading" className="space-y-3">
      <h2 id="catalog-heading" className="text-base font-semibold">
        Course catalog
      </h2>
      <form onSubmit={search} className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor="planner-search" className="mb-1 block text-sm">
            Search courses
          </label>
          <Input
            id="planner-search"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Course code or title"
          />
        </div>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>
      {catalog.isFetching || catalog.isPending ? (
        <div aria-busy="true" aria-label="Loading offered courses" className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : catalog.error ? (
        <RequestError
          title="Could not load courses"
          error={catalog.error}
          onRetry={() => void catalog.refetch()}
        />
      ) : catalog.data ? (
        <>
          <p className="text-xs text-[var(--color-fg-muted)]">
            {catalog.data.total} catalog courses
            {planner.search ? ` matching “${planner.search}”` : ''}
          </p>
          {catalog.data.items.length ? (
            <ul className="divide-y divide-[var(--color-border)]">
              {catalog.data.items.map((course) => (
                <li key={course.code} className="py-3">
                  <label className="flex min-h-11 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0 accent-[var(--color-primary)]"
                      checked={selected.some((item) => item.code === course.code)}
                      onChange={() => planner.toggleCourse(course)}
                    />
                    <span className="min-w-0">
                      <strong className="block text-sm">
                        {course.code} · {course.title}
                      </strong>
                      <span className="text-xs text-[var(--color-fg-muted)]">
                        {course.credits} credits · {course.kind}
                      </span>
                    </span>
                  </label>
                  <CourseSections course={course} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm">
              {planner.search
                ? 'No offered courses match this search. Try another code or title.'
                : 'No courses are offered in the current catalog. Refresh the data or check with the registrar.'}
            </p>
          )}
          {planner.search ? (
            <Button
              variant="ghost"
              onClick={() => {
                setDraft('')
                planner.setSearch('')
              }}
            >
              Clear search
            </Button>
          ) : null}
          <nav aria-label="Course pages" className="flex items-center justify-between gap-2">
            <Button
              variant="secondary"
              disabled={planner.offset === 0}
              onClick={planner.previousPage}
            >
              Previous courses
            </Button>
            <span className="text-xs">
              {catalog.data.items.length
                ? `${planner.offset + 1}–${planner.offset + catalog.data.items.length}`
                : '0'}{' '}
              of {catalog.data.total}
            </span>
            <Button
              variant="secondary"
              disabled={planner.offset + catalog.data.limit >= catalog.data.total}
              onClick={planner.nextPage}
            >
              Next courses
            </Button>
          </nav>
        </>
      ) : null}
    </section>
  )
}

function CourseSections({ course }: { course: CourseListItemRead }) {
  return (
    <details className="mt-1 text-xs text-[var(--color-fg-muted)]">
      <summary className="min-h-11 cursor-pointer py-3">
        {course.sections.length} offered sections · view meetings
      </summary>
      {course.sections.length ? (
        <ul className="space-y-3 pb-2 pl-2">
          {course.sections.map((section) => (
            <li key={section.id}>
              <p className="font-medium text-[var(--color-fg)]">
                {section.kind} {section.number} · {section.instructor ?? 'Instructor not provided'}{' '}
                · {section.free_seats} free seats
              </p>
              {section.slots?.length ? (
                <ul className="mt-1 space-y-1">
                  {sectionMeetings(section).map((meeting, index) => (
                    <li key={index}>{meeting}</li>
                  ))}
                </ul>
              ) : (
                <p>Meeting times are missing; timetable checks need this data.</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>No sections are offered for this course.</p>
      )}
    </details>
  )
}
