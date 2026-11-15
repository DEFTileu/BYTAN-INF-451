import { Button } from '@/components/ui/primitives'

import { CourseRow } from './CourseRow'
import { ElectiveSlots } from './ElectiveSlots'
import { groupCourses } from './format'
import { PaneSection } from './PaneSection'
import { usePlan } from './PlanContext'
import { TOUCH } from './tone'
import type { ElectiveOptionsState, PlanCourseX } from './types'

const LIST = 'm-0 flex list-none flex-col gap-2 p-0'

/** Required, already-registered, added and elective courses. Candidates and removed ones are in CandidateGroups. */
export function CourseGroups({
  electiveOptions,
}: {
  electiveOptions: Record<string, ElectiveOptionsState>
}) {
  const { t, view, actions } = usePlan()
  const groups = groupCourses(view.courses)

  const removeButton = (c: PlanCourseX) => (
    <Button
      size="sm"
      className={TOUCH}
      aria-label={t.course.removeLabel(c.code)}
      onClick={() => actions.onOp({ op: 'remove', code: c.code })}
    >
      {t.course.remove}
    </Button>
  )

  return (
    <>
      {groups.required.length > 0 && (
        <PaneSection title={t.groups.required}>
          <ul className={LIST}>
            {groups.required.map((c) => (
              <CourseRow key={c.code} course={c} actions={removeButton(c)} />
            ))}
          </ul>
        </PaneSection>
      )}
      {groups.registered.length > 0 && (
        <PaneSection title={t.groups.registered}>
          <ul className={LIST}>
            {groups.registered.map((c) => (
              <CourseRow
                key={c.code}
                course={c}
                actions={
                  actions.onEditRegistered && (
                    <Button
                      size="sm"
                      className={TOUCH}
                      aria-label={t.course.fixLabel(c.code)}
                      onClick={() => actions.onEditRegistered?.(c.code)}
                    >
                      {t.course.fix}
                    </Button>
                  )
                }
              />
            ))}
          </ul>
        </PaneSection>
      )}
      {view.slots.length > 0 && (
        <PaneSection title={t.groups.electives}>
          <ElectiveSlots electiveOptions={electiveOptions} />
        </PaneSection>
      )}
      {groups.added.length > 0 && (
        <PaneSection title={t.groups.added}>
          <ul className={LIST}>
            {groups.added.map((c) => (
              <CourseRow key={c.code} course={c} actions={removeButton(c)} />
            ))}
          </ul>
        </PaneSection>
      )}
    </>
  )
}
