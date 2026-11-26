import { useId, useState } from 'react'

import type { PlanCourse } from '@/api/types'
import { Button } from '@/components/ui/primitives'

import { CourseRow } from './CourseRow'
import { usePlan } from './PlanContext'
import { SectionPicker } from './SectionPicker'
import { TOUCH } from './tone'

/** A course the student is registered for. «Поправить» is the only way its sections change. */
export function RegisteredRow({ course }: { course: PlanCourse }) {
  const { t } = usePlan()
  const [open, setOpen] = useState(false)
  const panel = useId()

  return (
    <CourseRow
      course={course}
      actions={
        <Button
          variant="ghost"
          size="sm"
          className={TOUCH}
          aria-label={t.course.fixLabel(course.code)}
          aria-expanded={open}
          aria-controls={open ? panel : undefined}
          onClick={() => setOpen((o) => !o)}
        >
          {t.course.fix}
        </Button>
      }
    >
      {open && (
        <div className="px-3 pb-3">
          <SectionPicker id={panel} code={course.code} onClose={() => setOpen(false)} />
        </div>
      )}
    </CourseRow>
  )
}
