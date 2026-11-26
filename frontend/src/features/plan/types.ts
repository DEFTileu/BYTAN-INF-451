import type {
  CourseFacts,
  CourseSections,
  ElectiveOptionsView,
  OpResult,
  PlanOp,
  PlanOpsResult,
  PlanView,
  SeatChange,
  TermList,
} from '@/api/types'

import type { PaneTarget } from './focus'

export type Lang = 'ru' | 'en'

export type PlanPaneStatus = 'ready' | 'loading' | 'error'

export type ElectiveOptionsState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; view: ElectiveOptionsView }

/** A lookup the pane asked for by course code: on its way, failed, or here. */
export type Lookup<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: T }

/** The section whose pin the pane previews, and the server's dry run of it. */
export interface PinPreview {
  sectionId: string
  state: Lookup<PlanOpsResult>
}

export interface PlanActions {
  onOp: (op: PlanOp, expectedVersion?: number) => void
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
  /** A course's section bundles are wanted: the caller loads them into `sections`. */
  onRequestSections?: (code: string) => void
  /** A course's facts are wanted: the caller loads them into `facts`. */
  onRequestFacts?: (code: string) => void
  /** The pin of this section is to be previewed (null: no longer): the caller loads it into `preview`. */
  onPreviewPin?: (sectionId: string | null) => void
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
  /** By course code: what the section picker and «закрепить» list. */
  sections?: Record<string, Lookup<CourseSections>>
  /** By course code: the facts behind a prerequisite link. */
  facts?: Record<string, Lookup<CourseFacts>>
  /** What pinning the section named in `onPreviewPin` would do; nothing is saved. */
  preview?: PinPreview | null
  /** Seat counts the last refresh found moved. */
  seatChanges?: SeatChange[]
  /** Phone layout. */
  compact?: boolean
  /** The clock for "N мин назад"; a prop so the pane stays pure. */
  now?: Date
  /** The place in the plan the chat is pointing at: the pane shows the view that holds it. */
  jump?: PaneTarget | null
  onRetry?: () => void
}
