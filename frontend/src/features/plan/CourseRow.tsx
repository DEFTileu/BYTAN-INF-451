import type { ReactNode } from 'react'

import type { CourseSource, PlanCourse, PrereqRef } from '@/api/types'
import type { IconName } from '@/components/icons/Icon'
import { Icon } from '@/components/icons/Icon'
import { Button, Tag } from '@/components/ui/primitives'

import { FACTS_PANEL } from './CourseFactsPanel'
import { CourseDot, ROW } from './CourseList'
import { jumpToCourse, reasonText, registeredSections } from './format'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'
import { TOUCH, type PlanTone } from './tone'

/** Sources the group heading and status line do not already say. */
const TAGGED_SOURCES: CourseSource[] = ['debt', 'ahead', 'added']

const STATUS_STYLE: Record<PlanCourse['status'], { icon: IconName; tone: PlanTone }> = {
  available: { icon: 'check', tone: 'success' },
  provisional: { icon: 'wait', tone: 'warning' },
  locked: { icon: 'lock', tone: 'danger' },
  prereq_unknown: { icon: 'alert', tone: 'warning' },
  retake: { icon: 'retry', tone: 'accent' },
  no_sections: { icon: 'alert', tone: 'warning' },
  registered: { icon: 'check', tone: 'success' },
}

export function CourseRow({
  course,
  note,
  actions,
  children,
}: {
  course: PlanCourse
  /** Said before the status, e.g. the elective slot the course fills. */
  note?: string
  actions?: ReactNode
  /** Under the row: an expandable panel that belongs to it. */
  children?: ReactNode
}) {
  const { t, view, actions: cb } = usePlan()
  const style = STATUS_STYLE[course.status]
  const registered = course.status === 'registered'
  const sections = registered ? registeredSections(view, course.code, t) : []
  // A course that is simply available has nothing to add to its title.
  const says = course.status !== 'available' || note !== undefined
  const tagged = TAGGED_SOURCES.includes(course.source)
  const pinned = view.pins.filter(
    (id) =>
      view.timetable?.meetings.some((m) => m.section_id === id && m.course_code === course.code) ||
      id.startsWith(`${course.code}-`),
  )

  return (
    <li
      id={`plan-course-${course.code}`}
      tabIndex={-1}
      className="flex flex-col outline-none focus-visible:bg-accent/5"
    >
      <div className={ROW}>
        <CourseDot code={course.code} />
        <div className="min-w-0 flex-1">
          <div className="truncate" title={course.title}>
            <code className="font-mono text-xs font-semibold">{course.code}</code> {course.title}
          </div>
          {(says || tagged) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
              {says && (
                <StatusLine icon={style.icon} tone={style.tone} className="text-xs">
                  {note !== undefined && `${note} · `}
                  <StatusText course={course} sections={sections} />
                </StatusLine>
              )}
              {tagged && <Tag>{t.source[course.source]}</Tag>}
            </div>
          )}
        </div>
        <span className="shrink-0 text-xs text-fg-muted">{t.course.credits(course.credits)}</span>
        {actions}
      </div>

      {registered && sections.length === 0 && (
        <div className="px-3 pb-2 pl-[30px]">
          <StatusLine icon="alert" tone="warning" className="text-xs">
            {t.course.registeredUnknown}
          </StatusLine>
        </div>
      )}

      {pinned.map((id) => (
        <div
          key={id}
          className="flex flex-wrap items-center gap-2 px-3 pb-1.5 pl-[30px] text-xs text-fg-2"
        >
          <code className="font-mono">{t.course.pinned(id)}</code>
          <Button
            variant="ghost"
            size="sm"
            className={TOUCH}
            aria-label={t.course.unpinLabel(id)}
            onClick={() => cb.onOp({ op: 'unpin', section_id: id })}
          >
            {t.course.unpin}
          </Button>
        </div>
      ))}

      {children}
    </li>
  )
}

function StatusText({ course, sections }: { course: PlanCourse; sections: string[] }) {
  const { t } = usePlan()
  switch (course.status) {
    case 'available':
      return t.status.available
    case 'retake':
      return t.status.retake
    case 'no_sections':
      return t.status.noSections
    case 'prereq_unknown':
      return t.status.prereqUnknown
    case 'registered':
      return sections.length > 0
        ? t.course.registeredSection(sections.join(', '))
        : t.status.registered
    case 'locked':
      return (
        <>
          {t.status.locked}
          {' · '}
          {course.missing.length > 0 ? (
            <Refs prefix={t.status.lockedMissing} refs={course.missing} />
          ) : (
            reasonText(course, t)
          )}
        </>
      )
    case 'provisional':
      return course.provisional_for.length > 0 ? (
        <Refs prefix={t.status.provisional} refs={course.provisional_for} />
      ) : (
        reasonText(course, t)
      )
  }
}

/** "не хватает INF271 Operating Systems ⓘ, MAT101 ⓘ": a jump to the course's own row when the plan has one, and its facts on top of the pane. */
function Refs({ prefix, refs }: { prefix: string; refs: PrereqRef[] }) {
  const { t, view, factsOf, openFacts } = usePlan()
  const known = (code: string) =>
    view.courses.some((c) => c.code === code) || view.candidates.some((c) => c.code === code)
  return (
    <>
      {prefix}{' '}
      {refs.map((ref, i) => {
        const label = `${ref.code} ${ref.title}`
        const open = factsOf === ref.code
        return (
          <span key={ref.code}>
            {i > 0 && ', '}
            {known(ref.code) ? (
              <button
                type="button"
                title={t.jump}
                onClick={() => jumpToCourse(ref.code)}
                className="cursor-pointer font-medium underline underline-offset-2"
              >
                {label}
              </button>
            ) : (
              <b className="font-medium">{label}</b>
            )}
            <button
              type="button"
              aria-label={t.facts.open(ref.code)}
              title={t.facts.open(ref.code)}
              aria-expanded={open}
              aria-controls={open ? FACTS_PANEL : undefined}
              onClick={() => openFacts(open ? null : ref.code)}
              // The ::after widens the touch target without making the status line taller.
              className="relative ml-1 inline-flex cursor-pointer items-center rounded align-middle text-fg-muted hover:text-fg after:absolute after:-inset-2.5 after:content-['']"
            >
              <Icon name="doc" size={14} />
            </button>
          </span>
        )
      })}
    </>
  )
}
