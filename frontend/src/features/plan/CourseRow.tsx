import { useId, useState, type ReactNode } from 'react'

import type { CourseSource, PlanCourse, PrereqRef } from '@/api/types'
import type { IconName } from '@/components/icons/Icon'
import { Icon } from '@/components/icons/Icon'
import { Button, Tag } from '@/components/ui/primitives'

import { CourseFactsPanel } from './CourseFactsPanel'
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
  actions,
  children,
}: {
  course: PlanCourse
  actions?: ReactNode
  /** Under the actions: an expandable panel that belongs to this row. */
  children?: ReactNode
}) {
  const { t, view, actions: cb } = usePlan()
  const [factsOf, setFactsOf] = useState<string | null>(null)
  const factsPanel = useId()
  const style = STATUS_STYLE[course.status]
  const registered = course.status === 'registered'
  const sections = registered ? registeredSections(view, course.code, t) : []
  const pinned = view.pins.filter(
    (id) =>
      view.timetable?.meetings.some((m) => m.section_id === id && m.course_code === course.code) ||
      id.startsWith(`${course.code}-`),
  )

  return (
    <li
      id={`plan-course-${course.code}`}
      tabIndex={-1}
      className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3 outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <code className="font-mono text-[13px] font-semibold">{course.code}</code>
            <span className="font-medium">{course.title}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <StatusLine icon={style.icon} tone={style.tone}>
              <StatusText
                course={course}
                sections={sections}
                factsOf={factsOf}
                onFacts={(code) => setFactsOf((open) => (open === code ? null : code))}
                panel={factsPanel}
              />
            </StatusLine>
            {TAGGED_SOURCES.includes(course.source) && <Tag>{t.source[course.source]}</Tag>}
          </div>
        </div>
        <span className="shrink-0 text-[13px] text-fg-muted">
          {t.course.credits(course.credits)}
        </span>
      </div>

      {factsOf && (
        <CourseFactsPanel id={factsPanel} code={factsOf} onClose={() => setFactsOf(null)} />
      )}

      {registered && sections.length === 0 && (
        <StatusLine icon="alert" tone="warning">
          {t.course.registeredUnknown}
        </StatusLine>
      )}

      {pinned.map((id) => (
        <div key={id} className="flex flex-wrap items-center gap-2 text-[13px] text-fg-2">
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

      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      {children}
    </li>
  )
}

interface FactsLink {
  factsOf: string | null
  onFacts: (code: string) => void
  panel: string
}

function StatusText({
  course,
  sections,
  ...link
}: { course: PlanCourse; sections: string[] } & FactsLink) {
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
            <Refs prefix={t.status.lockedMissing} refs={course.missing} {...link} />
          ) : (
            reasonText(course, t)
          )}
        </>
      )
    case 'provisional':
      return course.provisional_for.length > 0 ? (
        <Refs prefix={t.status.provisional} refs={course.provisional_for} {...link} />
      ) : (
        reasonText(course, t)
      )
  }
}

/** "не хватает INF271 Operating Systems ⓘ, MAT101 ⓘ": a jump to the course's own row when the plan has one, and its facts under the row. */
function Refs({
  prefix,
  refs,
  factsOf,
  onFacts,
  panel,
}: { prefix: string; refs: PrereqRef[] } & FactsLink) {
  const { t, view } = usePlan()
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
              aria-controls={open ? panel : undefined}
              onClick={() => onFacts(ref.code)}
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
