import type { Lang } from '@/features/plan/types'
import { PERIODS } from '@/lib/periods'
import { toneOf } from '@/lib/tone'
import { cn } from '@/lib/cn'

import { boxStyle, COMPACT_ROW, DAYS, openSlots, type MeetingPick, type Placed } from './layout'
import { gridText } from './gridText'
import { kindStyle, MARK_CLASS } from './kindStyle'
import { MeetingBox } from './MeetingBox'

const TOTAL = PERIODS.length * COMPACT_ROW - 4
const ROWS_BAND =
  'repeating-linear-gradient(var(--color-bg) 0 30px, var(--color-surface) 30px 34px)'

/** Phone week: the whole day range in a narrow grid. The break is a 4px band between periods. */
export function CompactWeek({
  placed,
  plan,
  building,
  pick,
  lang,
}: {
  placed: Placed[]
  plan: string[]
  building: boolean
  pick?: MeetingPick
  lang?: Lang
}) {
  const text = gridText(lang)
  const slots = building ? openSlots(placed) : []
  return (
    <div className="rounded-2xl border border-line bg-surface py-2 pr-2">
      <div
        className="grid gap-x-1"
        style={{ gridTemplateColumns: '36px repeat(5, minmax(0, 1fr))' }}
      >
        <div />
        {DAYS.map((d) => (
          <div key={d} className="pb-1 text-center text-xs font-semibold text-fg-muted">
            {text.day(d)}
          </div>
        ))}
        <div className="relative font-mono text-[10px] text-fg-subtle" style={{ height: TOTAL }}>
          {PERIODS.map((p, i) => (
            <span key={p.n} className="absolute left-0" style={{ top: `${i * COMPACT_ROW}px` }}>
              {p.start}
            </span>
          ))}
        </div>
        {DAYS.map((_, day) => (
          <div
            key={day}
            className="relative rounded-[4px]"
            style={{ height: TOTAL, backgroundImage: ROWS_BAND }}
          >
            {placed.map((p, i) =>
              p.day === day ? (
                <CompactBlock
                  key={p.meeting.section_id + p.meeting.weekday + p.meeting.start}
                  p={p}
                  plan={plan}
                  index={i}
                  pick={pick}
                  text={text}
                />
              ) : null,
            )}
            {slots
              .filter((s) => s.day === day)
              .map((s) => (
                <div
                  key={`open-${s.day}-${s.first}`}
                  aria-hidden="true"
                  className="anim-shimmer absolute inset-x-0 rounded-md"
                  style={{
                    top: `${s.first * COMPACT_ROW}px`,
                    height: `${s.count * COMPACT_ROW - 4}px`,
                  }}
                />
              ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function CompactBlock({
  p,
  plan,
  index,
  pick,
  text,
}: {
  p: Placed
  plan: string[]
  index: number
  pick?: MeetingPick
  text: ReturnType<typeof gridText>
}) {
  const { meeting: m } = p
  const k = kindStyle(m.kind, toneOf(m.course_code, plan), p.clash)
  return (
    <MeetingBox
      meeting={m}
      pick={p.mark ? undefined : pick}
      note={p.mark && text.markLabel[p.mark]}
      className={cn(
        'anim-land absolute box-border overflow-hidden rounded-md px-1 py-0.5 text-[11px] leading-tight',
        k.className,
        p.mark && MARK_CLASS[p.mark],
      )}
      style={{ ...k.style, ...boxStyle(p, COMPACT_ROW, 4), animationDelay: `${index * 30}ms` }}
    >
      <span className="block truncate font-semibold">{m.course_code}</span>
      <span className="block truncate">{p.mark ? text.mark[p.mark] : text.kindShort(m.kind)}</span>
    </MeetingBox>
  )
}
