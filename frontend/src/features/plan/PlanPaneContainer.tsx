import { useState } from 'react'

import { planCall, usePlanCall, usePlanChecklist, usePlanView, useTerms } from '@/api/plan'
import { useAuth } from '@/features/auth/useAuth'

import { PlanPane } from './PlanPane'
import type { Lang, PlanActions } from './types'
import { useCourseLookups } from './useCourseLookups'
import { useElectiveOptions } from './useElectiveOptions'

const TERM_KEY = 'bytan.planTerm'

// Storage can be blocked; the pane then opens on the server's default term.
function readTerm(): string | undefined {
  try {
    return window.localStorage.getItem(TERM_KEY) ?? undefined
  } catch {
    return undefined
  }
}

function rememberTerm(id: string) {
  try {
    window.localStorage.setItem(TERM_KEY, id)
  } catch {
    // The choice still holds for this visit.
  }
}

/** The plan pane on the real API: the term, the data, every operation and the language of the account. */
export function PlanPaneContainer({ compact = false }: { compact?: boolean }) {
  const { account } = useAuth()
  const language: Lang = account?.language === 'en' ? 'en' : 'ru'
  const [chosen, setChosen] = useState(readTerm)

  const terms = useTerms()
  // A remembered term the server no longer offers falls back to the default.
  const term = terms.data
    ? terms.data.terms.some((t) => t.term_id === chosen)
      ? chosen
      : terms.data.default_term_id
    : undefined
  const view = usePlanView(term)
  const call = usePlanCall(term)
  const checklist = usePlanChecklist(term)
  const electives = useElectiveOptions(term)
  const lookups = useCourseLookups(term)

  const run = (c: Parameters<typeof call.mutate>[0]) => call.mutate(c)
  const actions: PlanActions = {
    onOp: (op) => run(planCall.ops([op])),
    onSelectTerm: (id) => {
      setChosen(id)
      rememberTerm(id)
      call.reset()
      checklist.reset()
    },
    onUndo: () => run(planCall.undo()),
    onFinalize: (confirmed) => run(planCall.finalize(confirmed)),
    onRefreshSeats: () => run(planCall.refresh()),
    onApplyRepair: (id) => run(planCall.repair(id)),
    onShowAlternatives: () => run(planCall.alternatives()),
    onSelectAlternative: (id) => run(planCall.select(id)),
    onToggleChecklistRow: checklist.toggle,
    onRequestElectiveOptions: electives.request,
    onRequestSections: lookups.requestSections,
    onRequestFacts: lookups.requestFacts,
  }

  const failed = (terms.isError && !terms.data) || (view.isError && !view.data)
  return (
    <PlanPane
      {...actions}
      status={failed ? 'error' : view.data ? 'ready' : 'loading'}
      view={view.data ?? null}
      terms={terms.data ?? null}
      language={language}
      busy={call.isPending}
      sync={call.data?.stale ? 'stale' : call.isError || checklist.isError ? 'failed' : null}
      results={call.data?.results}
      electiveOptions={electives.options}
      sections={lookups.sections}
      facts={lookups.facts}
      seatChanges={call.data?.changed}
      compact={compact}
      onRetry={() => {
        void terms.refetch()
        if (term) void view.refetch()
      }}
    />
  )
}
