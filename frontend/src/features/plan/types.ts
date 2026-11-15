import type {
  CourseStatus,
  Diagnostics,
  ElectiveOptionsView,
  PlanCourse,
  PlanOp,
  PlanView,
  TermList,
} from '@/api/types'

export type Lang = 'ru' | 'en'

export interface CourseRef {
  code: string
  title: string
}

/**
 * PlanCourse as the pane needs it. `types.ts` has no `provisional` status and no structured
 * prerequisite list yet (only the free-text `reason`); both are read through here until it does.
 */
export type PlanCourseX = Omit<PlanCourse, 'status'> & {
  status: CourseStatus | 'provisional'
  /** locked: the prerequisites the student has not passed. */
  missing?: CourseRef[]
  /** provisional: the in-progress prerequisites it counts on. */
  provisional_for?: CourseRef[]
}

/** The one place the pane widens the contract: `pins` and `diagnostics` are not in PlanView yet. */
export type PlanViewX = Omit<PlanView, 'courses'> & {
  courses: PlanCourseX[]
  pins?: string[]
  diagnostics?: Diagnostics | null
}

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
  onDismissRepair: (proposalId: string) => void
  onShowAlternatives: () => void
  onSelectAlternative: (id: string) => void
  onToggleChecklistRow: (sectionId: string, done: boolean) => void
  /** The slot's options are wanted: the caller loads them into `electiveOptions`. */
  onRequestElectiveOptions?: (slot: string) => void
  /** "Поправить" on an already-registered course. */
  onEditRegistered?: (code: string) => void
}

export interface PlanPaneProps extends PlanActions {
  status?: PlanPaneStatus
  view: PlanViewX | null
  terms: TermList | null
  language: Lang
  /** A plan operation is in flight: every control is disabled until it settles. */
  busy?: boolean
  /** Label of the step "Отменить" would undo, e.g. "ассистент: +INF271"; null when there is none. */
  undoLabel?: string | null
  electiveOptions?: Record<string, ElectiveOptionsState>
  /** Phone layout. */
  compact?: boolean
  /** The clock for "N мин назад"; a prop so the pane stays pure. */
  now?: Date
  onRetry?: () => void
}
