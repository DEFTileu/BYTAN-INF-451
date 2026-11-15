import type { Variant } from '@/api/types'
import { cn } from '@/lib/cn'
import { toneOf, toneVars } from '@/lib/tone'

import { DAYS, letterAt, placeMeetings, type Placed } from './layout'
import { Tag } from '@/components/ui/primitives'

/** Variant cards: how early, how free the free days are, how full the tightest section is. */
export function VariantCompare({
  variants,
  activeId,
  onSelect,
  plan,
}: {
  variants: Variant[]
  activeId: string | null
  onSelect: (id: string) => void
  plan: string[]
}) {
  const earliest = Math.min(...variants.map((v) => v.metrics.early_days))
  const latest = Math.max(...variants.map((v) => v.metrics.early_days))
  return (
    <div className="flex flex-col gap-3">
      {variants.map((v, i) => {
        const on = v.id === activeId
        const m = v.metrics
        const bestEarly = m.early_days === earliest && earliest !== latest
        const tight = m.tightest_seats !== null && m.tightest_seats <= 2
        return (
          <button
            key={v.id}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(v.id)}
            className={cn(
              'anim-rise press flex w-full cursor-pointer items-center gap-4 rounded-2xl bg-surface p-4 text-left text-fg hover:border-accent-soft',
              on ? 'border-[1.5px] border-accent' : 'border border-line',
            )}
          >
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <span className="flex items-center gap-2 font-semibold">
                Variant {letterAt(i)}
                {bestEarly && <Tag>Fewest early starts</Tag>}
              </span>
              <span className="grid grid-cols-[repeat(3,auto)] justify-start gap-x-4 gap-y-1 text-xs text-fg-muted">
                <span>Before 10:30</span>
                <span>On free days</span>
                <span>Tightest section</span>
                <span className="text-[13px] font-semibold text-fg">
                  {m.early_days} {m.early_days === 1 ? 'day' : 'days'}
                </span>
                <span className="text-[13px] font-semibold text-fg">
                  {m.free_day_classes === 0
                    ? 'None'
                    : `${m.free_day_classes} ${m.free_day_classes === 1 ? 'class' : 'classes'}`}
                </span>
                <span
                  className={cn('text-[13px] font-semibold', tight ? 'text-warning' : 'text-fg')}
                >
                  {m.tightest_section ?? '—'}
                  {m.tightest_seats !== null && ` · ${m.tightest_seats} left`}
                </span>
              </span>
            </span>
            <MiniWeek placed={placeMeetings(v.meetings, v.conflicts)} plan={plan} />
          </button>
        )
      })}
    </div>
  )
}

/** A thumbnail of the week: 5 columns of 13 periods at 10px each, solid tone bars. */
export function MiniWeek({ placed, plan }: { placed: Placed[]; plan: string[] }) {
  return (
    <span
      aria-hidden="true"
      className="grid shrink-0 gap-[3px]"
      style={{ gridTemplateColumns: 'repeat(5, 20px)' }}
    >
      {DAYS.map((_, day) => (
        <span key={day} className="relative h-[130px] rounded-[3px] bg-bg">
          {placed
            .filter((p) => p.day === day)
            .map((p) => (
              <span
                key={p.meeting.section_id + p.meeting.start}
                className="absolute inset-x-0.5 rounded-sm"
                style={{
                  top: `${p.first * 10}px`,
                  height: `${p.count * 10 - 2}px`,
                  backgroundColor: toneVars(toneOf(p.meeting.course_code, plan)).stripe,
                }}
              />
            ))}
        </span>
      ))}
    </span>
  )
}
