import { useEffect, useMemo, useState } from 'react'

import type { CourseFacts, CourseSections, OpResult, PlanView, SeatChange } from '@/api/types'
import { cn } from '@/lib/cn'

import { CandidateGroups } from './CandidateGroups'
import { Checklist, ChecklistFooter } from './Checklist'
import { CourseFactsPanel } from './CourseFactsPanel'
import { CourseGroups } from './CourseGroups'
import { DiagnosticsCard } from './DiagnosticsCard'
import { FinalizeBar } from './FinalizeBar'
import { Notice } from './Notice'
import { PlanEmpty, PlanError, PlanSkeleton } from './PaneStates'
import { PlanProvider } from './PlanContext'
import { OpNotices, SeatChanges } from './OpNotices'
import { PlanHeader } from './PlanHeader'
import { PreferenceChips } from './PreferenceChips'
import { RepairCard } from './RepairCard'
import { STRINGS } from './strings'
import { TimetableSection } from './TimetableSection'
import type { Lookup, PlanActions, PlanPaneProps } from './types'

const NO_OPTIONS = {}
const NO_RESULTS: OpResult[] = []
const NO_CHANGES: SeatChange[] = []
const NO_SECTIONS: Record<string, Lookup<CourseSections>> = {}
const NO_FACTS: Record<string, Lookup<CourseFacts>> = {}

/**
 * The right-hand plan pane. Everything comes in as props and every decision goes out as a
 * callback: there is no fetching here, so the same pane runs on fixtures and on the API.
 * It fills the height it is given: the header and the footer stay, the plan scrolls between them.
 */
export function PlanPane({
  status = 'ready',
  view,
  terms,
  language,
  busy = false,
  sync = null,
  results = NO_RESULTS,
  electiveOptions = NO_OPTIONS,
  sections = NO_SECTIONS,
  facts = NO_FACTS,
  preview = null,
  seatChanges = NO_CHANGES,
  compact = false,
  now,
  jump,
  onRetry,
  ...callbacks
}: PlanPaneProps) {
  const t = STRINGS[language]
  const pad = compact ? 'px-4' : 'px-5'

  // overflow-clip: a sheet sliding in from below must not make the phone wrapper scrollable, or
  // focusing it scrolls the whole pane up. Clip (unlike hidden) is not a scroll container itself.
  return (
    <section
      aria-label={t.title}
      aria-busy={status === 'loading' || busy}
      className="relative flex h-full min-h-0 min-w-0 flex-col overflow-clip bg-surface-2 text-sm"
    >
      <h2 className="sr-only">{t.title}</h2>
      {status === 'loading' ? (
        <div className={cn('flex-1 overflow-y-auto py-4', pad)}>
          <PlanSkeleton t={t} />
        </div>
      ) : status === 'error' || !view ? (
        <div className={cn('flex-1 overflow-y-auto py-4', pad)}>
          <PlanError t={t} onRetry={onRetry} />
        </div>
      ) : (
        <ReadyPane
          key={view.term.term_id}
          view={view}
          terms={terms}
          language={language}
          busy={busy}
          sync={sync}
          results={results}
          electiveOptions={electiveOptions}
          sections={sections}
          facts={facts}
          preview={preview}
          seatChanges={seatChanges}
          compact={compact}
          now={now}
          jump={jump}
          {...callbacks}
        />
      )}
    </section>
  )
}

type ReadyProps = Omit<PlanPaneProps, 'status' | 'view' | 'onRetry'> & { view: PlanView }

function ReadyPane({
  view,
  terms,
  language,
  busy = false,
  sync = null,
  results = NO_RESULTS,
  electiveOptions = NO_OPTIONS,
  sections = NO_SECTIONS,
  facts = NO_FACTS,
  preview = null,
  seatChanges = NO_CHANGES,
  compact = false,
  now,
  jump,
  ...callbacks
}: ReadyProps) {
  const t = STRINGS[language]
  const [factsOf, openFacts] = useState<string | null>(null)
  // The checklist replaces the plan while a built one is open; «Назад к плану» closes it until it is rebuilt.
  const [backToPlan, setBackToPlan] = useState(false)
  const actions: PlanActions = {
    ...callbacks,
    onFinalize: (confirmed) => {
      setBackToPlan(false)
      callbacks.onFinalize(confirmed)
    },
  }
  const checklist = view.final && !backToPlan ? view.final : null
  // A jump from the chat shows the view that holds its target before the scroll looks for it.
  useEffect(() => {
    if (jump) setBackToPlan(jump.kind !== 'checklist')
  }, [jump])
  // Stable between renders so the export sheet is not rebuilt each time; a new plan refreshes it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const clock = useMemo(() => now ?? new Date(), [now, view])

  return (
    <PlanProvider
      value={{
        t,
        lang: language,
        view,
        actions,
        sections,
        facts,
        factsOf,
        openFacts,
        preview,
        compact,
        now: clock,
      }}
    >
      <p role="status" className="sr-only">
        {busy ? t.busy : ''}
      </p>
      {/* A disabled fieldset disables every control inside it while an operation is in flight. */}
      <fieldset disabled={busy} className="m-0 flex min-h-0 min-w-0 flex-1 flex-col border-0 p-0">
        <PlanHeader terms={terms} />
        <div
          className={cn(
            'flex min-h-0 flex-1 flex-col gap-4.5 overflow-y-auto py-4',
            compact ? 'px-4' : 'px-5',
          )}
        >
          {factsOf && <CourseFactsPanel code={factsOf} onClose={() => openFacts(null)} />}
          {sync && (
            <Notice tone={sync === 'failed' ? 'danger' : 'accent'} alert={sync === 'failed'}>
              {t.sync[sync]}
            </Notice>
          )}
          <OpNotices results={results} />
          <SeatChanges changes={seatChanges} />
          {checklist ? (
            <>
              <RepairCard />
              <Checklist final={checklist} />
            </>
          ) : (
            <>
              {view.term.mode !== 'preview' && (
                <>
                  <RepairCard />
                  <DiagnosticsCard />
                </>
              )}
              {view.courses.length + view.slots.length + view.candidates.length === 0 ? (
                <PlanEmpty t={t} />
              ) : (
                <>
                  <CourseGroups electiveOptions={electiveOptions} />
                  <CandidateGroups electiveOptions={electiveOptions} />
                </>
              )}
              <PreferenceChips />
              <TimetableSection />
            </>
          )}
        </div>
        {checklist ? (
          <ChecklistFooter onBack={() => setBackToPlan(true)} />
        ) : (
          <FinalizeBar onOpenChecklist={() => setBackToPlan(false)} />
        )}
      </fieldset>
    </PlanProvider>
  )
}
