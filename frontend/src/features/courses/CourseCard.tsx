import type { ReactNode } from 'react'

import type { CourseListItemRead } from '@/api/generated'
import { Badge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { CourseEligibility } from '@/features/courses/CourseEligibility'
import { SectionList } from '@/features/courses/SectionList'

export function CourseCard({
  course,
  showEligibility = false,
  selectionControl,
}: {
  course: CourseListItemRead
  showEligibility?: boolean
  selectionControl?: ReactNode
}) {
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-sm text-[var(--color-fg-muted)]">{course.code}</p>
          <h2 className="text-base font-semibold text-[var(--color-fg)]">{course.title}</h2>
        </div>
        <Badge tone={course.kind === 'mandatory' ? 'info' : 'neutral'}>
          {course.kind === 'mandatory' ? 'Mandatory' : 'Elective'}
        </Badge>
      </div>

      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-[var(--color-fg-muted)]">
        <div className="flex gap-1">
          <dt>Credits:</dt>
          <dd className="font-medium text-[var(--color-fg)]">{course.credits}</dd>
        </div>
        {course.department ? (
          <div className="flex gap-1">
            <dt>Department:</dt>
            <dd>{course.department}</dd>
          </div>
        ) : null}
      </dl>

      {showEligibility ? <CourseEligibility courseCode={course.code} /> : null}
      {selectionControl}

      <div className="border-t border-[var(--color-border)] pt-3">
        <SectionList sections={course.sections} courseCode={course.code} />
      </div>
    </Card>
  )
}
