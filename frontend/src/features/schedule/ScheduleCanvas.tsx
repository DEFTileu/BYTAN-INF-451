import {
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react'
import { useState, type AnimationEventHandler, type RefObject, type ReactNode } from 'react'

import { DayAgenda } from '@/features/schedule/DayAgenda'
import { DAYS, type ScheduleSection } from '@/features/schedule/types'
import { WeekCalendar } from '@/features/schedule/WeekCalendar'
import { cn } from '@/lib/cn'

export type PlanStep = { label: string; done: boolean }

/** A read-only view of the assistant prototype's selected sections. No academic verdict is made here. */
export function ScheduleCanvas({
  sections,
  steps,
  expanded,
  arriving,
  headingRef,
  onArrivalEnd,
  onCollapse,
  onToggleExpand,
  note,
  onNoteChange,
  source = 'fixture',
  children,
  liveSectionCount,
  preview = false,
}: {
  sections: ScheduleSection[]
  steps: PlanStep[]
  expanded: boolean
  arriving: boolean
  headingRef: RefObject<HTMLHeadingElement | null>
  onArrivalEnd: AnimationEventHandler<HTMLElement>
  onCollapse: () => void
  onToggleExpand: () => void
  note: string
  onNoteChange: (value: string) => void
  source?: 'fixture' | 'sdu_platform'
  children?: ReactNode
  liveSectionCount?: number
  preview?: boolean
}) {
  const [showGrid, setShowGrid] = useState(false)
  const periods = sections.reduce((sum, section) => sum + section.slots, 0)
  const daysWithClasses = DAYS.filter((day) => sections.some((section) => section.day === day))
  const nextStep = steps.find((step) => !step.done)

  return (
    <section
      id="schedule-canvas"
      aria-labelledby="schedule-heading"
      className={cn(
        'schedule-pane flex min-w-0 flex-col overflow-hidden bg-[var(--color-surface)]/45',
        arriving && 'pane-arriving',
      )}
      onAnimationEnd={onArrivalEnd}
      // A region of the boot intro's stagger (features/boot-intro).
      data-bi-layer="2"
      data-bi-dy="10"
    >
      <header className="flex min-h-16 shrink-0 items-center gap-3 border-b border-[var(--color-border)]/60 pr-2 pl-5">
        <CalendarDays className="size-5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2
            id="schedule-heading"
            ref={headingRef}
            tabIndex={-1}
            className="truncate text-sm font-semibold text-[var(--color-fg)]"
          >
            Semester schedule
          </h2>
          <p className="text-xs text-[var(--color-fg-muted)]">
            {preview
              ? 'Preview · Apply a variant to save it in BYTAN'
              : source === 'sdu_platform'
                ? `BYTAN draft · ${liveSectionCount ?? sections.length} selected sections · Register manually in SDU`
                : `Sample draft · ${liveSectionCount ?? sections.length} selected sections · Not checked against live SDU data`}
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

      <div className="@container min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
        {children ?? (
          <>
            <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
              <p className="text-xs font-medium text-[var(--color-fg-muted)]">Draft at a glance</p>
              <p className="mt-1 text-sm text-[var(--color-fg)]">
                {sections.length} {sections.length === 1 ? 'section' : 'sections'} · {periods}{' '}
                {periods === 1 ? 'class period' : 'class periods'} · {daysWithClasses.length}{' '}
                {daysWithClasses.length === 1 ? 'day' : 'days'}
              </p>
              <p className="mt-2 text-xs leading-5 text-[var(--color-fg-muted)]">
                {source === 'sdu_platform'
                  ? 'This is only a BYTAN draft preview. No saved SDU timetable or verified section selections are available here yet.'
                  : 'Times and teachers below are sample data. Conflicts, prerequisites, seats and registration availability have not been verified.'}
              </p>
              {nextStep ? (
                <p className="mt-3 border-t border-[var(--color-border)] pt-3 text-sm text-[var(--color-fg)]">
                  <span className="font-semibold">Next step:</span> {nextStep.label}. Choose or
                  change sections in the assistant.
                </p>
              ) : sections.length ? (
                <p className="mt-3 border-t border-[var(--color-border)] pt-3 text-sm text-[var(--color-fg)]">
                  <CheckCircle2
                    className="mr-1 inline size-4 text-[var(--color-success)]"
                    aria-hidden="true"
                  />
                  Draft selections are complete. Review them before making any registration
                  decision.
                </p>
              ) : null}
            </div>

            {sections.length === 0 ? (
              <EmptySchedule onCollapse={onCollapse} source={source} />
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--color-fg)]">
                    Selected sections
                  </h3>
                  <button
                    type="button"
                    onClick={onCollapse}
                    className="min-h-11 rounded-[var(--radius-md)] px-3 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary)]/10"
                  >
                    Change in assistant
                  </button>
                </div>
                <DayAgenda sections={sections} />
              </div>
            )}

            <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
              <label
                htmlFor="schedule-draft-note"
                className="block text-sm font-semibold text-[var(--color-fg)]"
              >
                Your comment on this draft
              </label>
              <p
                id="schedule-draft-note-help"
                className="mt-1 text-xs leading-5 text-[var(--color-fg-muted)]"
              >
                Note what you want to change or ask about. This stays in this chat while the page is
                open; it is not sent to SDU or the assistant.
              </p>
              <textarea
                id="schedule-draft-note"
                value={note}
                onChange={(event) => onNoteChange(event.currentTarget.value)}
                aria-describedby="schedule-draft-note-help"
                maxLength={500}
                rows={3}
                placeholder="For example: I would prefer a free Friday."
                className="mt-3 w-full resize-y rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] p-3 text-sm text-[var(--color-fg)] outline-none placeholder:text-[var(--color-fg-subtle)] focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
              />
            </div>

            {sections.length > 0 ? (
              <div className="hidden border-t border-[var(--color-border)] pt-4 @min-[42rem]:block">
                <button
                  type="button"
                  aria-expanded={showGrid}
                  onClick={() => setShowGrid((current) => !current)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-[var(--radius-md)] px-2 text-left text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface)]"
                >
                  <span>{showGrid ? 'Hide weekly grid' : 'Show weekly grid'}</span>
                  {showGrid ? (
                    <ChevronUp className="size-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="size-4" aria-hidden="true" />
                  )}
                </button>
                {showGrid ? (
                  <div className="mt-3">
                    <WeekCalendar sections={sections} />
                  </div>
                ) : null}
                <p className="mt-1 text-xs text-[var(--color-fg-muted)]">
                  {showGrid
                    ? 'The grid is available when this panel is wide enough; the day list above works at every size.'
                    : 'Open the grid for a visual week overview; the day list above has the full details.'}
                </p>
              </div>
            ) : null}
          </>
        )}
      </div>
    </section>
  )
}

const HEADER_BUTTON =
  'grid size-11 shrink-0 place-items-center rounded-full text-[var(--color-fg-muted)] transition-colors duration-150 ease-fluid hover:bg-[var(--color-surface)]/70 hover:text-[var(--color-fg)]'

function EmptySchedule({
  onCollapse,
  source,
}: {
  onCollapse: () => void
  source: 'fixture' | 'sdu_platform'
}) {
  return (
    <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-strong)]/60 bg-[var(--color-surface)] p-5">
      <span className="grid size-10 place-items-center rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
        <CalendarPlus className="size-5" aria-hidden="true" />
      </span>
      <h3 className="mt-3 text-sm font-semibold text-[var(--color-fg)]">
        No sections selected yet
      </h3>
      <p className="mt-1 text-xs leading-5 text-[var(--color-fg-muted)]">
        {source === 'sdu_platform'
          ? 'Live section selection is not connected yet. Chat can show course and section records, but cannot add them to this draft.'
          : 'Choose sections in the assistant to see their days, times and teachers here.'}
      </p>
      {source === 'fixture' ? (
        <button
          type="button"
          onClick={onCollapse}
          className="mt-3 min-h-11 rounded-[var(--radius-md)] bg-[var(--color-primary)] px-4 text-sm font-medium text-[var(--color-primary-fg)]"
        >
          Choose sections
        </button>
      ) : null}
    </div>
  )
}
