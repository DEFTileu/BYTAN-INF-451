import { Tag } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import type { Card } from '@/api/types'
import { sectionRooms, sectionWhen } from '../format'
import { cardSurface, type CardActions } from './shared'

type Data = Extract<Card, { kind: 'course' }>['data']

/** "INF351 · Semester 4, year 2 · 8 ECTS · Electives group" without empty parts. */
function courseMeta(c: Data): string {
  const when = c.semester ? `Semester ${c.semester}${c.year ? `, year ${c.year}` : ''}` : null
  return [c.code, c.department || null, when, c.ects ? `${c.ects} ECTS` : null, c.elective_group]
    .filter(Boolean)
    .join(' · ')
}

function hours(c: Data): string | null {
  const parts = [
    c.theory_hours != null ? `Lectures ${c.theory_hours} h` : null,
    c.practice_hours ? `Practice ${c.practice_hours} h` : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}

function prerequisites(c: Data): string {
  if (!c.prerequisites_known) {
    return c.requisites_text
      ? `Prerequisites (from SDU): ${c.requisites_text}`
      : 'Prerequisites not published by SDU'
  }
  return c.requires.length ? `Prerequisites: ${c.requires.join(', ')}` : 'No prerequisites'
}

export function CourseCard({ data }: { data: Data } & CardActions) {
  return (
    <div className={cn(cardSurface, 'flex flex-col gap-4 p-5')}>
      <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
        <div className="flex flex-col">
          <span className="text-xs text-fg-muted">{courseMeta(data)}</span>
          <span className="font-display text-lg font-medium sm:text-xl">{data.title}</span>
        </div>
        <Tag>
          {data.kind === 'elective' ? 'Elective' : 'Mandatory'} · {data.credits} credits
        </Tag>
      </div>
      <div className="grid grid-cols-[28px_minmax(0,1fr)_52px_52px] gap-x-2 sm:grid-cols-[64px_minmax(0,1fr)_96px_80px] sm:gap-x-3 gap-y-2 text-[13px]">
        <span className="text-fg-subtle">
          <span className="sm:hidden">#</span>
          <span className="hidden sm:inline">Section</span>
        </span>
        <span className="text-fg-subtle">When</span>
        <span className="text-fg-subtle">Room</span>
        <span className="text-right text-fg-subtle">Seats</span>
        {data.sections.map((s) => (
          <div key={s.id} className="contents">
            <code className="font-mono">{s.number}</code>
            <span className="min-w-0 sm:truncate">{sectionWhen(s)}</span>
            <span className="truncate">{sectionRooms(s)}</span>
            <span className={cn('text-right', s.seats_left <= 0 && 'text-danger-ink')}>
              {s.seats_left <= 0 ? 'Full' : `${s.seats_left} left`}
            </span>
          </div>
        ))}
      </div>
      {hours(data) && <span className="text-[13px] text-fg-muted">{hours(data)}</span>}
      <span className="text-[13px] text-fg-muted">{prerequisites(data)}</span>
    </div>
  )
}
