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
import { scheduleCopy } from '@/features/schedule/scheduleCopy'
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
  language = 'en',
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
  language?: string
}) {
  const copy = scheduleCopy(language)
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
            {copy.heading}
          </h2>
          <p className="text-xs text-[var(--color-fg-muted)]">
            {preview
              ? copy.subtitlePreview
              : source === 'sdu_platform'
                ? copy.subtitleSdu
                : copy.subtitleSample(liveSectionCount ?? sections.length)}
          </p>
        </div>
        <button
          type="button"
          aria-label={copy.collapse}
          onClick={onCollapse}
          className={HEADER_BUTTON}
        >
          <X className="size-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={expanded ? copy.restore : copy.expand}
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
              <p className="text-xs font-medium text-[var(--color-fg-muted)]">{copy.glance}</p>
              <p className="mt-1 text-sm text-[var(--color-fg)]">
                {copy.glanceSummary(sections.length, periods, daysWithClasses.length)}
              </p>
              <p className="mt-2 text-xs leading-5 text-[var(--color-fg-muted)]">
                {source === 'sdu_platform' ? copy.sduDisclaimer : copy.fixtureDisclaimer}
              </p>
              {nextStep ? (
                <p className="mt-3 border-t border-[var(--color-border)] pt-3 text-sm text-[var(--color-fg)]">
                  <span className="font-semibold">{copy.nextStep}</span> {nextStep.label}.{' '}
                  {copy.nextStepHint}
                </p>
              ) : sections.length ? (
                <p className="mt-3 border-t border-[var(--color-border)] pt-3 text-sm text-[var(--color-fg)]">
                  <CheckCircle2
                    className="mr-1 inline size-4 text-[var(--color-success)]"
                    aria-hidden="true"
                  />
                  {copy.complete}
                </p>
              ) : null}
            </div>

            {sections.length === 0 ? (
              <EmptySchedule onCollapse={onCollapse} source={source} copy={copy} />
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--color-fg)]">
                    {copy.selectedSections}
                  </h3>
                  <button
                    type="button"
                    onClick={onCollapse}
                    className="min-h-11 rounded-[var(--radius-md)] px-3 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary)]/10"
                  >
                    {copy.changeInAssistant}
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
                {copy.noteLabel}
              </label>
              <p
                id="schedule-draft-note-help"
                className="mt-1 text-xs leading-5 text-[var(--color-fg-muted)]"
              >
                {copy.noteHelp}
              </p>
              <textarea
                id="schedule-draft-note"
                value={note}
                onChange={(event) => onNoteChange(event.currentTarget.value)}
                aria-describedby="schedule-draft-note-help"
                maxLength={500}
                rows={3}
                placeholder={copy.notePlaceholder}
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
                  <span>{showGrid ? copy.hideGrid : copy.showGrid}</span>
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
                  {showGrid ? copy.gridOpenHint : copy.gridClosedHint}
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
  copy,
}: {
  onCollapse: () => void
  source: 'fixture' | 'sdu_platform'
  copy: ReturnType<typeof scheduleCopy>
}) {
  return (
    <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-strong)]/60 bg-[var(--color-surface)] p-5">
      <span className="grid size-10 place-items-center rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
        <CalendarPlus className="size-5" aria-hidden="true" />
      </span>
      <h3 className="mt-3 text-sm font-semibold text-[var(--color-fg)]">{copy.emptyTitle}</h3>
      <p className="mt-1 text-xs leading-5 text-[var(--color-fg-muted)]">
        {source === 'sdu_platform' ? copy.emptySdu : copy.emptyFixture}
      </p>
      {source === 'fixture' ? (
        <button
          type="button"
          onClick={onCollapse}
          className="mt-3 min-h-11 rounded-[var(--radius-md)] bg-[var(--color-primary)] px-4 text-sm font-medium text-[var(--color-primary-fg)]"
        >
          {copy.chooseSections}
        </button>
      ) : null}
    </div>
  )
}
