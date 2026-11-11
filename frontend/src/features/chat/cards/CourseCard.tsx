import { Tag } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import type { Card } from '@/api/types'
import { sectionRooms, sectionWhen } from '../format'
import { cardSurface, type CardActions } from './shared'

type Data = Extract<Card, { kind: 'course' }>['data']

export function CourseCard({ data }: { data: Data } & CardActions) {
  return (
    <div className={cn(cardSurface, 'flex flex-col gap-4 p-5')}>
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex flex-col">
          <span className="text-xs text-fg-muted">
            {data.code} · {data.department}
          </span>
          <span className="font-display text-xl font-medium">{data.title}</span>
        </div>
        <Tag>
          {data.kind === 'elective' ? 'Elective' : 'Mandatory'} · {data.credits} credits
        </Tag>
      </div>
      <div className="grid grid-cols-[64px_minmax(0,1fr)_96px_80px] gap-x-3 gap-y-2 text-[13px]">
        <span className="text-fg-subtle">Section</span>
        <span className="text-fg-subtle">When</span>
        <span className="text-fg-subtle">Room</span>
        <span className="text-right text-fg-subtle">Seats</span>
        {data.sections.map((s) => (
          <div key={s.id} className="contents">
            <code className="font-mono">{s.number}</code>
            <span className="min-w-0 truncate">{sectionWhen(s)}</span>
            <span className="truncate">{sectionRooms(s)}</span>
            <span className={cn('text-right', s.seats_left <= 0 && 'text-danger-ink')}>
              {s.seats_left <= 0 ? 'Full' : `${s.seats_left} left`}
            </span>
          </div>
        ))}
      </div>
      {data.requires.length > 0 && (
        <span className="text-[13px] text-fg-muted">Prerequisite {data.requires.join(', ')}</span>
      )}
    </div>
  )
}
