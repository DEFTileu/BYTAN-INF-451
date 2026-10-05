import {
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Circle,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react'
import type { AnimationEventHandler, ReactNode, RefObject } from 'react'

import { DayAgenda } from '@/features/schedule/DayAgenda'
import { KIND_TONES } from '@/features/schedule/tones'
import { timeMinutes, type ScheduleSection } from '@/features/schedule/types'
import { WeekCalendar } from '@/features/schedule/WeekCalendar'
import { cn } from '@/lib/cn'

export type PlanStep = { label: string; done: boolean }

/**
 * The live schedule beside the assistant: where the plan stands, then the week itself.
 *
 * It replaced four glass tiles, a bordered hour-by-day cell grid, a "Selected sections" card that
 * repeated the grid, and a separate plan card. What is left is one summary block (the plan's steps
 * and three figures) and one calendar — on a phone, an agenda of the same sections.
 *
 * Presentation only: the page owns which sections are chosen and which steps are done. The one
 * number computed here, weekly hours, is a display sum of the durations it already shows.
 */
export function ScheduleCanvas({
  sections,
  steps,
  feasible = false,
  expanded,
  arriving,
  headingRef,
  onArrivalEnd,
  onCollapse,
  onToggleExpand,
}: {
  sections: ScheduleSection[]
  steps: PlanStep[]
  feasible?: boolean
  expanded: boolean
  arriving: boolean
  headingRef: RefObject<HTMLHeadingElement | null>
  onArrivalEnd: AnimationEventHandler<HTMLElement>
  onCollapse: () => void
  onToggleExpand: () => void
}) {
  const sectionCount = new Set(sections.map((section) => section.sectionId)).size
  const hours =
    sections.reduce(
      (sum, section) => sum + timeMinutes(section.end) - timeMinutes(section.start),
      0,
    ) / 60

  return (
    <section
      id="schedule-canvas"
      aria-labelledby="schedule-heading"
      className={cn(
        'schedule-pane flex min-w-0 flex-col overflow-hidden bg-[var(--color-surface)]/45',
        arriving && 'pane-arriving',
      )}
      onAnimationEnd={onArrivalEnd}
    >
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--color-border)]/60 pr-2 pl-5">
        <CalendarDays className="size-5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2
            id="schedule-heading"
            ref={headingRef}
            // Focused by the page when this pane replaces the conversation below 1024px.
            tabIndex={-1}
            className="truncate text-sm font-semibold text-[var(--color-fg)]"
          >
            Semester schedule
          </h2>
          <p className="truncate text-xs text-[var(--color-fg-muted)]">
            Returned timetable · {sectionCount} sections · {sections.length} meetings
          </p>
        </div>
        <button
          type="button"
          aria-label="Collapse schedule"
          onClick={onCollapse}
          className={HEADER_BUTTON}
        >
          <X className="size-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={expanded ? 'Restore split view' : 'Expand schedule'}
          onClick={onToggleExpand}
          className={HEADER_BUTTON}
        >
          {expanded ? (
            <Minimize2 className="size-4" aria-hidden="true" />
          ) : (
            <Maximize2 className="size-4" aria-hidden="true" />
          )}
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
        <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)]">
          {/* The plan, in order. Text beside every mark, so progress is never a colour alone. */}
          <ol
            aria-label="Registration plan"
            className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-[var(--color-border)] px-4 py-3 text-xs"
          >
            {steps.map((step, index) => (
              <li key={step.label} className="flex items-center gap-2">
                {index > 0 ? (
                  // Dropped on a phone, where the steps wrap and a dash would start a line.
                  <span
                    aria-hidden="true"
                    className="hidden h-px w-4 bg-[var(--color-border-strong)]/50 sm:block"
                  />
                ) : null}
                {step.done ? (
                  <CheckCircle2 className="size-4 text-[var(--color-success)]" aria-hidden="true" />
                ) : (
                  <Circle className="size-4 text-[var(--color-fg-subtle)]" aria-hidden="true" />
                )}
                <span
                  className={step.done ? 'text-[var(--color-fg)]' : 'text-[var(--color-fg-muted)]'}
                >
                  {step.label}
                  <span className="sr-only">{step.done ? ', done' : ', to do'}</span>
                </span>
              </li>
            ))}
          </ol>

          <dl className="grid grid-cols-3 divide-x divide-[var(--color-border)]">
            <Figure label="Sections" value={String(sectionCount)} />
            <Figure label="Meeting hours" value={String(Number(hours.toFixed(2)))} />
            <Figure
              label="Conflicts"
              value={feasible ? 'None found' : 'Not checked'}
              icon={
                feasible ? (
                  <CheckCircle2 className="size-4 text-[var(--color-success)]" aria-hidden="true" />
                ) : undefined
              }
            />
          </dl>
        </div>

        <div className="@container space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--color-fg)]">This week</h3>
            {/* The legend is what makes the two colours mean something to a sighted reader. */}
            <ul
              aria-label="Legend"
              className="flex items-center gap-3 text-xs text-[var(--color-fg-muted)]"
            >
              {(['required', 'elective'] as const).map((kind) => (
                <li key={kind} className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className={cn('h-3 w-1 rounded-full', KIND_TONES[kind].bar)}
                  />
                  {KIND_TONES[kind].label}
                </li>
              ))}
            </ul>
          </div>

          {/* Grid or agenda by the *pane's* width, not the viewport's: beside an open sidebar at
              ~1024px the pane is ~360px, and six day columns there left ~24px per event. */}
          <div className="hidden @min-[42rem]:block">
            <WeekCalendar
              sections={sections}
              overlay={sections.length === 0 ? <EmptyWeek framed={false} /> : undefined}
            />
          </div>
          <div className="@min-[42rem]:hidden">
            {sections.length === 0 ? <EmptyWeek framed /> : <DayAgenda sections={sections} />}
          </div>
        </div>
      </div>
    </section>
  )
}

const HEADER_BUTTON =
  'grid size-11 shrink-0 place-items-center rounded-full text-[var(--color-fg-muted)] transition-colors duration-150 ease-fluid hover:bg-[var(--color-surface)]/70 hover:text-[var(--color-fg)]'

function Figure({ label, value, icon }: { label: string; value: string; icon?: ReactNode }) {
  return (
    <div className="min-w-0 px-4 py-3">
      <dt className="text-xs leading-tight text-[var(--color-fg-muted)]">{label}</dt>
      <dd className="mt-1 flex items-center gap-1.5 text-xl font-semibold text-[var(--color-fg)] tabular-nums">
        {icon}
        {value}
      </dd>
    </div>
  )
}

/**
 * Why the week is empty and what fills it — never a bare "No data". Over the empty grid it keeps
 * the week's frame (days and hours) visible behind it; in the narrow agenda it is its own box.
 */
function EmptyWeek({ framed }: { framed: boolean }) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-2 text-center',
        framed
          ? 'rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-strong)]/60 bg-[var(--color-surface)]/60 px-6 py-10'
          : 'max-w-xs rounded-[var(--radius-md)] bg-[var(--color-surface)]/90 px-5 py-4 shadow-[var(--shadow-sm)]',
      )}
    >
      <span className="grid size-10 place-items-center rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
        <CalendarPlus className="size-5" aria-hidden="true" />
      </span>
      <p className="text-sm font-medium text-[var(--color-fg)]">Your week is empty</p>
      <p className="max-w-xs text-xs text-[var(--color-fg-muted)]">
        Build a timetable to see the returned sections here, with their actual meeting days and
        times.
      </p>
    </div>
  )
}
