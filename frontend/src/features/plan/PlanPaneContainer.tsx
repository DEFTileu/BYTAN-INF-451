import { planCall, usePinPreview, usePlanCall, usePlanChecklist, usePlanView } from '@/api/plan'
import { useAuth } from '@/features/auth/useAuth'

import type { PaneTarget } from './focus'
import { PlanPane } from './PlanPane'
import type { Lang, PlanActions } from './types'
import { useCourseLookups } from './useCourseLookups'
import { useElectiveOptions } from './useElectiveOptions'
import { usePlanTerm, type PlanTerm } from './usePlanTerm'

/**
 * The plan pane on the real API: the term, the data, every operation and the language of the account.
 * The workspace passes `planTerm` when the chat needs the same term; alone, the pane keeps its own.
 */
export function PlanPaneContainer({
  chatId,
  compact = false,
  planTerm,
  jump,
}: {
  chatId?: string
  compact?: boolean
  planTerm?: PlanTerm
  jump?: PaneTarget | null
}) {
  const { account } = useAuth()
  const language: Lang = account?.language === 'en' ? 'en' : 'ru'
  const own = usePlanTerm(!planTerm)
  const { terms, term, select } = planTerm ?? own
  const view = usePlanView(term, chatId)
  const call = usePlanCall(term, chatId)
  const checklist = usePlanChecklist(term, chatId)
  const electives = useElectiveOptions(term, chatId)
  const lookups = useCourseLookups(term, chatId)
  const pinPreview = usePinPreview(term, view.data?.version, chatId)

  const run = (c: Parameters<typeof call.mutate>[0]) => call.mutate(c)
  const actions: PlanActions = {
    onOp: (op, expectedVersion) => run(planCall.ops([op], expectedVersion)),
    onSelectTerm: (id) => {
      select(id)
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
    onPreviewPin: (id) => {
      const failedNow = pinPreview.preview?.state.status === 'error'
      if (failedNow && id === pinPreview.preview?.sectionId) pinPreview.retry()
      pinPreview.show(id)
    },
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
      preview={pinPreview.preview}
      seatChanges={call.data?.changed}
      compact={compact}
      jump={jump}
      onRetry={() => {
        void terms.refetch()
        if (term) void view.refetch()
      }}
    />
  )
}
