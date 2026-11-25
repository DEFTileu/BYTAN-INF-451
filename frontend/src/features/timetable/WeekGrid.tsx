import type { Lang } from '@/features/plan/types'
import { PERIODS } from '@/lib/periods'
import { toneOf } from '@/lib/tone'
import { cn } from '@/lib/cn'

import {
  boxStyle,
  DAYS,
  GRID_HEIGHT,
  openSlots,
  ROW,
  type MeetingPick,
  type Placed,
} from './layout'
import { gridText } from './gridText'
import { BREAK_TICK, kindStyle, MARK_CLASS } from './kindStyle'
import { MeetingBox } from './MeetingBox'

const BREAK_BAND = 'repeating-linear-gradient(transparent 0 40px, var(--color-line-2) 40px 46px)'

export function WeekGrid({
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
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
      <div
        className="grid min-w-[480px] gap-x-1.5 py-3 pr-3"
        style={{ gridTemplateColumns: '44px repeat(5, minmax(0, 1fr))' }}
      >
        <div />
        {DAYS.map((d) => (
          <div key={d} className="pb-2 text-center text-xs font-semibold text-fg-muted">
            {text.day(d)}
          </div>
        ))}
        <div
          className="relative font-mono text-[11px] text-fg-subtle"
          style={{ height: GRID_HEIGHT }}
        >
          {PERIODS.map((p, i) => (
            <span
              key={p.n}
              className="absolute left-0 flex flex-col leading-tight"
              style={{ top: `${i * ROW}px` }}
            >
              <span className="text-fg">{p.start}</span>
              <span>P{p.n}</span>
            </span>
          ))}
        </div>
        {DAYS.map((_, day) => (
          <div
            key={day}
            className="relative"
            style={{ height: GRID_HEIGHT, backgroundImage: BREAK_BAND }}
          >
            {placed.map((p, i) =>
              p.day === day ? (
                <MeetingBlock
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
                  className="anim-shimmer absolute right-0 left-0 rounded-md"
                  style={{ top: `${s.first * ROW}px`, height: `${s.count * ROW - 6}px` }}
                />
              ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function MeetingBlock({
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
  const { meeting: m, count } = p
  const k = kindStyle(m.kind, toneOf(m.course_code, plan), p.clash)
  return (
    <MeetingBox
      meeting={m}
      pick={p.mark ? undefined : pick}
      note={p.mark && text.markLabel[p.mark]}
      className={cn(
        'anim-land absolute box-border flex flex-col overflow-hidden rounded-md px-1.5 py-1 text-xs leading-tight',
        k.className,
        p.mark && MARK_CLASS[p.mark],
      )}
      style={{ ...k.style, ...boxStyle(p, ROW, 6), animationDelay: `${index * 40}ms` }}
    >
      {count > 1 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-1"
          style={{ backgroundImage: BREAK_TICK }}
        />
      )}
      <b className="truncate font-semibold">{m.course_code}</b>
      {/* One-period blocks are 40px tall: only one line fits under the code. */}
      {count > 1 ? (
        <>
          <span className="truncate">{text.kind(m.kind)}</span>
          <span className="truncate opacity-80">{p.mark ? text.mark[p.mark] : m.room}</span>
        </>
      ) : (
        <span className="truncate">{p.mark ? text.mark[p.mark] : m.room}</span>
      )}
    </MeetingBox>
  )
}
