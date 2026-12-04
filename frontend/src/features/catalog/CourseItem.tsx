import { useId } from 'react'

import type { Course, Section, SectionKind } from '@/api/types'
import { Tag } from '@/components/ui/primitives'
import { StatusLine } from '@/features/plan/StatusLine'

import type { CatalogCopy } from './strings'

const KINDS: SectionKind[] = ['lecture', 'practice', 'lab']
/** SDU's own section notation: 01-N is a lecture, 01-P a practice, 01-L a lab. */
const LETTER: Record<SectionKind, string> = { lecture: 'N', practice: 'P', lab: 'L' }

function Seats({ section, t }: { section: Section; t: CatalogCopy }) {
  // A capacity of 0 means the source sent no seat data, not a closed section.
  if (section.capacity <= 0) return <span className="text-fg-muted">{t.seatsUnknown}</span>
  if (section.seats_left <= 0)
    return (
      <StatusLine icon="alert" tone="danger">
        {t.full}
      </StatusLine>
    )
  return (
    <span className="text-fg-muted tabular-nums">
      {t.seats(section.seats_left, section.capacity)}
    </span>
  )
}

function SectionRow({ section, t }: { section: Section; t: CatalogCopy }) {
  return (
    // A fixed label column, so the times of every section line up.
    <li className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 text-[13px]">
      <span className="font-mono font-medium">
        {section.number}-{LETTER[section.kind]}
      </span>
      <div className="flex flex-col gap-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-x-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          {section.slots.length === 0 && <span className="text-fg-muted">{t.timeUnknown}</span>}
          {section.slots.map((slot) => (
            <span key={`${slot.weekday}-${slot.start}`} className="tabular-nums">
              <abbr title={t.days[slot.weekday]} className="no-underline">
                {t.daysShort[slot.weekday]}
              </abbr>{' '}
              {slot.start}–{slot.end}
              {slot.room && ` · ${slot.room}`}
            </span>
          ))}
          {section.instructor && <span className="text-fg-muted">{section.instructor}</span>}
        </div>
        <Seats section={section} t={t} />
      </div>
    </li>
  )
}

/** One course of the catalog: code, title, credits, then its sections by kind in the server's order. */
export function CourseItem({ course, t }: { course: Course; t: CatalogCopy }) {
  const titleId = useId()
  const facts = [
    t.creditCount(course.credits),
    course.department,
    course.semester ? t.semester(course.semester) : '',
  ].filter(Boolean)
  return (
    <article
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 md:p-5"
    >
      <header className="flex items-start justify-between gap-3">
        <h2 id={titleId} className="flex min-w-0 flex-col gap-0.5">
          <span className="font-mono text-[13px] font-normal text-fg-muted">{course.code}</span>{' '}
          <span className="text-base leading-snug font-semibold">{course.title}</span>
        </h2>
        <Tag className="shrink-0">{t.kinds[course.kind]}</Tag>
      </header>
      <p className="text-sm text-fg-2">{facts.join(' · ')}</p>
      {course.sections.length === 0 ? (
        <StatusLine icon="alert" tone="warning">
          {t.noSections}
        </StatusLine>
      ) : (
        <div className="flex flex-col gap-3 border-t border-line-2 pt-3">
          {KINDS.map((kind) => {
            const sections = course.sections.filter((s) => s.kind === kind)
            if (sections.length === 0) return null
            return (
              <section key={kind} className="flex flex-col gap-2">
                <h3 className="text-[13px] font-semibold text-fg-muted">{t.sectionKinds[kind]}</h3>
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {sections.map((s) => (
                    <SectionRow key={s.id} section={s} t={t} />
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}
    </article>
  )
}
