import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { PlannerCatalog } from '@/features/registration/PlannerCatalog'
import { PlannerResults } from '@/features/registration/PlannerResults'
import { RequestError } from '@/features/registration/RequestError'
import type { RegistrationPlanner } from '@/features/registration/useRegistrationPlanner'

const SOURCES = {
  fixture: 'Synthetic fixture data',
  stored: 'Saved BYTAN profile · fixture catalog',
  sdu: 'SDU Platform data',
}

export function PlannerContent({ planner }: { planner: RegistrationPlanner }) {
  const { context, catalog, selected } = planner
  if (context.isPending || context.isFetching)
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading registration data">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    )
  if (context.error)
    return (
      <RequestError
        title="Could not load registration data"
        error={context.error}
        onRetry={planner.refreshContext}
      />
    )
  if (!context.data) return null
  const reason = !selected.length
    ? 'Choose at least one course to check and build.'
    : catalog.isFetching
      ? 'Wait for the course catalog to finish loading.'
      : catalog.error
        ? 'Load the course catalog before checking your selection.'
        : planner.busy
          ? 'Academic checks and timetable search are running.'
          : null
  return (
    <div className="space-y-5">
      <div className="space-y-2 border-b border-[var(--color-border)] pb-4">
        <p className="text-sm font-medium">{SOURCES[context.data.source]}</p>
        <p className="text-xs text-[var(--color-fg-muted)]">
          {context.data.offered_courses.length} offered courses · {context.data.section_count}{' '}
          sections. This planner checks data; it does not submit a registration.
        </p>
        <Button variant="ghost" onClick={planner.refreshContext}>
          Refresh registration data
        </Button>
        {context.data.missing_data.length ? (
          <Alert tone="warning" title="Some registration data is missing" announce={false}>
            <ul className="space-y-1">
              {context.data.missing_data.map((gap, index) => (
                <li key={index}>{gap.message}</li>
              ))}
            </ul>
          </Alert>
        ) : null}
      </div>
      <PlannerCatalog planner={planner} />
      <section
        aria-labelledby="selected-heading"
        className="space-y-3 border-t border-[var(--color-border)] pt-4"
      >
        <h2 id="selected-heading" className="text-base font-semibold">
          Selected courses ({selected.length})
        </h2>
        {selected.length ? (
          <ul className="space-y-1">
            {selected.map((course) => (
              <li key={course.code} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {course.code} · {course.title}
                </span>
                <Button
                  variant="ghost"
                  aria-label={`Remove ${course.code}`}
                  onClick={() => planner.toggleCourse(course)}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <Button disabled={Boolean(reason)} onClick={planner.submit}>
          Check and build timetable
        </Button>
        {reason ? <p className="text-xs text-[var(--color-fg-muted)]">{reason}</p> : null}
      </section>
      <PlannerResults planner={planner} />
    </div>
  )
}
