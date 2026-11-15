import type { ElectiveOptionsView, OpResult, PlanOp, PlanView, TermList } from '@/api/types'

export type Lang = 'ru' | 'en'

export type PlanPaneStatus = 'ready' | 'loading' | 'error'

export type ElectiveOptionsState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; view: ElectiveOptionsView }

export interface PlanActions {
  onOp: (op: PlanOp) => void
  onSelectTerm: (termId: string) => void
  onUndo: () => void
  onFinalize: (confirmed: boolean) => void
  onRefreshSeats: () => void
  onApplyRepair: (proposalId: string) => void
  onShowAlternatives: () => void
  onSelectAlternative: (id: string) => void
  onToggleChecklistRow: (sectionId: string, done: boolean) => void
  /** The slot's options are wanted: the caller loads them into `electiveOptions`. */
  onRequestElectiveOptions?: (slot: string) => void
}

export interface PlanPaneProps extends PlanActions {
  status?: PlanPaneStatus
  view: PlanView | null
  terms: TermList | null
  language: Lang
  /** A plan operation is in flight: every control is disabled until it settles. */
  busy?: boolean
  /** The last operation hit a newer plan (shown instead), or failed. */
  sync?: 'stale' | 'failed' | null
  /** What the last operation answered; rejected ones are shown, in the student's language. */
  results?: OpResult[]
  electiveOptions?: Record<string, ElectiveOptionsState>
  /** Phone layout. */
  compact?: boolean
  /** The clock for "N мин назад"; a prop so the pane stays pure. */
  now?: Date
  onRetry?: () => void
}
