import { WEEKDAY_LABEL } from '@/lib/periods'
import { toneOf } from '@/lib/tone'
import { cn } from '@/lib/cn'

import { DAYS, KIND_LABEL, meetingLabel, periodText, rangeText, type Placed } from './layout'
import { kindStyle } from './kindStyle'

/** Phone day view: a five-day strip and the chosen day's classes in time order. */
export function DayAgenda({
  placed,
  plan,
  day,
  onDay,
  building,
}: {
  placed: Placed[]
  plan: string[]
  day: number
  onDay: (day: number) => void
  building: boolean
}) {
  const items = placed.filter((p) => p.day === day).sort((a, b) => a.first - b.first)
  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" aria-label="Day" className="relative grid grid-cols-5">
        <span
          aria-hidden="true"
          className="slide absolute inset-y-0 left-0 w-1/5 rounded-xl bg-surface shadow-[0_1px_2px_rgba(23,20,31,0.08)]"
          style={{ transform: `translateX(${day * 100}%)` }}
        />
        {DAYS.map((d, i) => {
          const dayItems = placed.filter((p) => p.day === i)
          const clash = dayItems.some((p) => p.clash)
          const on = i === day
          return (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onDay(i)}
              className={cn(
                'press relative flex h-[52px] cursor-pointer flex-col items-center justify-center rounded-xl text-fg-muted hover:text-fg',
                on && 'text-fg',
              )}
            >
              <span className="text-[13px] font-medium">{WEEKDAY_LABEL[d]}</span>
              <span
                className={cn(
                  'text-[11px]',
                  clash ? 'text-danger-ink' : on ? 'text-fg' : 'text-fg-subtle',
                )}
              >
                {dayItems.length === 0
                  ? 'free'
                  : `${dayItems.length} ${dayItems.length === 1 ? 'class' : 'classes'}`}
              </span>
            </button>
          )
        })}
      </div>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((p, i) => {
          const { meeting: m, count } = p
          const k = kindStyle(m.kind, toneOf(m.course_code, plan), p.clash)
          return (
            <li
              key={m.section_id + m.weekday + m.start}
              className="anim-rise flex gap-2"
              style={{ animationDelay: `${i * 30}ms` }}
            >
              <span className="flex w-11 shrink-0 flex-col pt-3 font-mono text-xs leading-snug text-fg-muted">
                <span className="text-fg">{m.start}</span>
                <span>{periodText(p.first, count)}</span>
              </span>
              <div
                role="group"
                aria-label={meetingLabel(m)}
                className={cn(
                  'flex min-w-0 flex-1 flex-col gap-0.5 rounded-xl p-3 text-[13px]',
                  k.className,
                )}
                style={k.style}
              >
                <div className="flex justify-between gap-2">
                  <b className="font-semibold">{m.course_code}</b>
                  <span className="shrink-0 font-mono text-xs">{rangeText(m, count)}</span>
                </div>
                <span>
                  {KIND_LABEL[m.kind]} · {m.room}
                </span>
                {p.clash && <span className="text-xs font-semibold">Overlaps another section</span>}
              </div>
            </li>
          )
        })}
      </ol>
      {items.length === 0 && !building && (
        <div className="rounded-2xl border-[1.5px] border-dashed border-line-strong p-8 text-center text-[13px] text-fg-muted">
          No classes this day
        </div>
      )}
      {building && <div aria-hidden="true" className="anim-shimmer h-16 rounded-xl" />}
    </div>
  )
}
