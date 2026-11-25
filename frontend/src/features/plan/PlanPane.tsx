import type { CourseFacts, CourseSections, OpResult, SeatChange } from '@/api/types'
import { cn } from '@/lib/cn'

import { CandidateGroups } from './CandidateGroups'
import { Checklist } from './Checklist'
import { CourseGroups } from './CourseGroups'
import { FinalizeBar } from './FinalizeBar'
import { Notice } from './Notice'
import { PlanEmpty, PlanError, PlanSkeleton } from './PaneStates'
import { PlanProvider } from './PlanContext'
import { OpNotices, SeatChanges } from './OpNotices'
import { PlanHeader } from './PlanHeader'
import { PreferenceChips } from './PreferenceChips'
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
  onRetry,
  ...callbacks
}: PlanPaneProps) {
  const t = STRINGS[language]
  const actions: PlanActions = callbacks

  return (
    <section
      aria-label={t.title}
      aria-busy={status === 'loading' || busy}
      className={cn('flex min-w-0 flex-col gap-5', compact ? 'px-4 py-4' : 'px-6 py-5')}
    >
      <h2 className="sr-only">{t.title}</h2>
      {status === 'loading' ? (
        <PlanSkeleton t={t} />
      ) : status === 'error' || !view ? (
        <PlanError t={t} onRetry={onRetry} />
      ) : (
        <PlanProvider
          value={{
            t,
            lang: language,
            view,
            actions,
            sections,
            facts,
            preview,
            compact,
            now: now ?? new Date(),
          }}
        >
          <p role="status" className="sr-only">
            {busy ? t.busy : ''}
          </p>
          {/* A disabled fieldset disables every control inside it while an operation is in flight. */}
          <fieldset disabled={busy} className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0">
            <PlanHeader terms={terms} />
            {sync && (
              <Notice tone={sync === 'failed' ? 'danger' : 'accent'} alert={sync === 'failed'}>
                {t.sync[sync]}
              </Notice>
            )}
            <OpNotices results={results} />
            <SeatChanges changes={seatChanges} />
            {view.courses.length + view.slots.length + view.candidates.length === 0 ? (
              <PlanEmpty t={t} />
            ) : (
              <>
                <CourseGroups electiveOptions={electiveOptions} />
                <CandidateGroups electiveOptions={electiveOptions} />
              </>
            )}
            <PreferenceChips />
            <TimetableSection key={view.term.term_id} />
            <FinalizeBar />
            {view.final && <Checklist final={view.final} />}
          </fieldset>
        </PlanProvider>
      )}
    </section>
  )
}
