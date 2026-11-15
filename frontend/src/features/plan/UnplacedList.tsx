import { filterLabel, courseTitle, unplacedCourses } from './format'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'

/** Courses the builder could not place, each with the reason it gave. */
export function UnplacedList() {
  const { t, view } = usePlan()
  const items = unplacedCourses(view)
  if (items.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      <h4 className="m-0 text-[13px] font-semibold text-fg-2">{t.timetable.unplacedTitle}</h4>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((u) => (
          <li
            key={u.code}
            className="flex flex-col gap-1 rounded-xl border border-warning bg-warning-bg p-3"
          >
            <span className="flex flex-wrap items-baseline gap-x-2 text-fg">
              <code className="font-mono text-[13px] font-semibold">{u.code}</code>
              <span className="font-medium">{courseTitle(view, u.code)}</span>
            </span>
            <StatusLine icon="alert" tone="warning">
              {t.timetable.unplacedReason[u.reason]}
              {u.filters.length > 0 &&
                ` · ${t.timetable.filters(u.filters.map((f) => filterLabel(f, t)).join(', '))}`}
              {u.conflicts_with.length > 0 &&
                ` · ${t.timetable.conflictsWith(u.conflicts_with.join(', '))}`}
            </StatusLine>
          </li>
        ))}
      </ul>
    </div>
  )
}
