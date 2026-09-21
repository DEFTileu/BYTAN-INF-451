import type { CourseRead } from '@/api/generated'
import { Badge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'

export function CourseCard({ course }: { course: CourseRead }) {
  return (
    <Card className="flex flex-col gap-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-sm text-[var(--color-fg-muted)]">{course.code}</p>
          <h3 className="text-base font-semibold text-[var(--color-fg)]">{course.title}</h3>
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
    </Card>
  )
}
