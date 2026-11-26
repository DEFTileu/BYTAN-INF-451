import type { PlanCourse } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { IconButton } from '@/components/ui/primitives'

import { CourseRow } from './CourseRow'
import { CourseList } from './CourseList'
import { ElectiveSlots } from './ElectiveSlots'
import { groupCourses } from './format'
import { PaneSection } from './PaneSection'
import { usePlan } from './PlanContext'
import { RegisteredRow } from './RegisteredRow'
import type { ElectiveOptionsState } from './types'

/** Required, already-registered, added and elective courses. Candidates and removed ones are in CandidateGroups. */
export function CourseGroups({
  electiveOptions,
}: {
  electiveOptions: Record<string, ElectiveOptionsState>
}) {
  const { t, view, actions, compact } = usePlan()
  const groups = groupCourses(view.courses)

  const removeButton = (c: PlanCourse) => (
    <IconButton
      label={t.course.removeLabel(c.code)}
      size={compact ? 44 : 36}
      onClick={() => actions.onOp({ op: 'remove', code: c.code })}
    >
      <Icon name="close" size={16} />
    </IconButton>
  )

  return (
    <>
      {groups.required.length > 0 && (
        <PaneSection title={t.groups.required}>
          <CourseList>
            {groups.required.map((c) => (
              <CourseRow key={c.code} course={c} actions={removeButton(c)} />
            ))}
          </CourseList>
        </PaneSection>
      )}
      {groups.registered.length > 0 && (
        <PaneSection title={t.groups.registered}>
          <CourseList>
            {groups.registered.map((c) => (
              <RegisteredRow key={c.code} course={c} />
            ))}
          </CourseList>
        </PaneSection>
      )}
      {view.slots.length > 0 && (
        <PaneSection title={t.groups.electives}>
          <ElectiveSlots electiveOptions={electiveOptions} />
        </PaneSection>
      )}
      {groups.added.length > 0 && (
        <PaneSection title={t.groups.added}>
          <CourseList>
            {groups.added.map((c) => (
              <CourseRow key={c.code} course={c} actions={removeButton(c)} />
            ))}
          </CourseList>
        </PaneSection>
      )}
    </>
  )
}
