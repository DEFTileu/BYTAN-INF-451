// Mirror of server/bytan/assistant/contract.py (the v2 agent, behind BYTAN_ASSISTANT_V2). Change both together.
// The chat UI that reads it runs only with VITE_PLANNER_V2=true.

import type { ApiErrorBody, CourseStatus, PlanView, ReasonCode } from '@/api/types'

/** Read per call, not at import, so a test can switch the flag. */
export const plannerV2Enabled = () => import.meta.env.VITE_PLANNER_V2 === 'true'

/** The opening brief of a term: a click whose question id is this and which carries no options. */
export const GREETING = 'greeting'

export type Purpose =
  | 'choose_term'
  | 'choose_elective'
  | 'choose_alternative'
  | 'pick_section'
  | 'relax'
  | 'confirm'
  | 'next_step'
  | 'clarify'

/** A click: the answer to a question card. `question_id` is `<purpose>` or `<purpose>:<ref>`, echoed back as sent. */
export interface ActionV2 {
  question_id: string
  option_ids: string[]
}

/** One client frame: the term the pane shows, and either the student's text or a click. */
export type SendMessageV2 = { term_id: string } & (
  { text: string; action?: undefined } | { action: ActionV2; text?: undefined }
)

export interface QuestionOptionV2 {
  id: string
  label: string
  meta: string
}

export interface QuestionV2 {
  id: string
  purpose: Purpose
  ref: string | null
  title: string
  options: QuestionOptionV2[]
  multi: boolean
}

/** `running` exists only for the trace shown while a tool works. */
export type ToolStatusV2 =
  'running' | 'ok' | 'validation_error' | 'insufficient_data' | 'system_error'

export interface ToolTraceV2 {
  id: string
  name: string
  status: ToolStatusV2
  note: string
}

export interface PrereqRefV2 {
  code: string
  title: string
}

/** The missing prerequisites of a locked course, as a tree: a node that is not passed lists what it needs. */
export interface ChainNode {
  code: string
  title: string
  passed: boolean
  requires?: ChainNode[]
}

export interface SectionCounts {
  lectures: number
  practices: number
  labs: number
  with_seats: number
  seats_left: number
}

/** `course` and `locked`. A locked card made from the answer alone carries only code, title, credits and missing. */
export interface CourseCardData {
  code: string
  title: string
  credits: number
  status?: CourseStatus | 'passed' | 'in_progress' | 'no_data'
  reason_code?: ReasonCode
  params?: Record<string, string>
  missing?: PrereqRefV2[]
  chain?: ChainNode[]
  opens?: PrereqRefV2[]
  sections?: SectionCounts
  semester?: number | null
}

export interface RecordCardData {
  program: string
  year: number | null
  semesters_closed: number
  credits_earned: number
  gpa: number | null
  failed: PrereqRefV2[]
  in_progress: PrereqRefV2[]
}

export interface ElectiveSignal {
  name: 'interest' | 'fits_unchanged' | 'unlocks' | 'seats_open' | 'low_seats'
  weight: number
  /** English fallback. */
  detail: string
}

export interface ElectiveOption {
  code: string
  title: string
  credits: number
  eligible: boolean | null
  reason: string
  reason_code: ReasonCode
  params: Record<string, string>
  seats_left: number
  fits: boolean
  fits_unchanged: boolean
  unlocks: string[]
  signals: ElectiveSignal[]
  score: number
}

export interface ElectivesCardData {
  slot: string
  group: string | null
  current: string | null
  ranked: ElectiveOption[]
  unavailable: ElectiveOption[]
}

export interface SectionItem {
  id: string
  kind: 'lecture' | 'practice' | 'lab'
  instructor: string
  seats_left: number
  meetings: Array<{ day: string; start: string; end: string; room: string }>
  children: string[]
  in_timetable: boolean
  pinned: boolean
}

export interface SectionsCardData {
  code: string
  sections: SectionItem[]
  bundles: Array<{
    sections: string[]
    seats_left: number
    fits: boolean
    current: boolean
    pinned: boolean
  }>
  bundles_total: number
  registered: string[]
  links_known: boolean
}

export interface AlternativesCardData {
  alternatives: Array<{
    id: string
    labels: string[]
    penalty: number
    sections: number
    metrics: {
      gaps: number
      days: string[]
      earliest_start: string | null
      latest_end: string | null
      min_seats: number | null
    } | null
  }>
}

/** What `finalize_plan` made, or what `show checklist` shows: the two differ, and a card may carry either. */
export interface ChecklistCardData {
  status?: 'done'
  sections?: number
  riskiest?: Array<{ section: string; course: string; seats_left: number | null; backups: number }>
  warnings?: Array<{ code: string; ref: string | null; message: string }>
  rows?: Array<{
    section: string
    course: string
    seats_left: number | null
    registered: boolean
    backups: number
  }>
  outdated?: boolean
}

export interface IssuesCardData {
  issues: Array<{ code: string; severity: 'blocking' | 'warning' | 'info'; ref: string | null }>
}

/** A compact card showing where an answer's facts came from. `kind` is a string: v1 kinds appear in old chats. */
export type SourceCard =
  | { kind: 'course' | 'locked'; tool: string; ref: string | null; data: CourseCardData }
  | { kind: 'record'; tool: string; ref: string | null; data: RecordCardData }
  | { kind: 'electives'; tool: string; ref: string | null; data: ElectivesCardData }
  | { kind: 'sections'; tool: string; ref: string | null; data: SectionsCardData }
  | { kind: 'alternatives'; tool: string; ref: string | null; data: AlternativesCardData }
  | { kind: 'checklist'; tool: string; ref: string | null; data: ChecklistCardData }
  | { kind: 'issues'; tool: string; ref: string | null; data: IssuesCardData }

export interface MessageV2 {
  id: string
  role: 'user' | 'assistant'
  text: string
  term_id: string | null
  plan_version: number | null
  tools: ToolTraceV2[]
  cards: SourceCard[]
  question: QuestionV2 | null
  created_at: string
}

/** GET /api/chats/{id} while the v2 agent is on: the v1 shape with v2 messages. */
export interface ChatV2 {
  id: string
  title: string
  messages: MessageV2[]
  variants: unknown[]
  saved: unknown | null
}

export interface PlanEvent {
  term_id: string
  version: number
  view: PlanView
}

export type UiAction = 'show_timetable'

type FrameBody =
  | { event: 'tool'; data: ToolTraceV2 }
  | { event: 'plan'; data: PlanEvent }
  | { event: 'card'; data: SourceCard }
  | { event: 'question'; data: QuestionV2 }
  | { event: 'ui'; data: { action: UiAction } }
  | { event: 'delta'; data: { text: string } }
  | { event: 'done'; data: MessageV2 }
  | { event: 'error'; data: ApiErrorBody }

/**
 * A socket frame. The turn's own frames carry `turn_id` and `seq` (a client drops a repeat of both);
 * an error before the turn starts (a bad frame, a dead session) is only `{event, data}`.
 */
export type FrameV2 = FrameBody & { turn_id?: string; seq?: number }
