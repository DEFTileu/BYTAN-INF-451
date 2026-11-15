// Mirror of server/bytan/schemas.py. Change both together.

export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat'
export type SectionKind = 'lecture' | 'practice' | 'lab'
export type Language = 'en' | 'ru' | 'kk'
export type Theme = 'system' | 'light' | 'dark'

export interface Credentials {
  email: string
  password: string
}

export interface Me {
  id: string
  email: string
  first_name: string
  last_name: string
  program: string
  year: number | null
  credit_limit: number
  source: 'email' | 'sdu'
  language: Language
  theme: Theme
  synced_at: string | null
}

export type MeUpdate = Partial<
  Pick<Me, 'first_name' | 'last_name' | 'program' | 'year' | 'language' | 'theme'>
>

export interface SignInMethods {
  email: boolean
  sdu: boolean
}

export interface TranscriptRow {
  code: string
  title: string
  grade: string
  passed: boolean
  credits: number
  /** Curriculum semester, 1-based; null when SDU gives none. */
  semester?: number | null
  ects?: number | null
  kind?: 'mandatory' | 'elective' | null
  /** Taken this semester: grade is "IP", not a result. */
  in_progress?: boolean
  /** 4.0 scale, from the letter grade. */
  grade_point?: number | null
}

export interface SemesterSummary {
  semester: number | null
  credits_earned: number
  gpa: number | null
}

export interface Preferences {
  earliest_start: string | null
  free_days: Weekday[]
}

export interface Profile {
  me: Me
  transcript: TranscriptRow[]
  /** Estimate from letter grades, credit-weighted. */
  gpa?: number | null
  credits_earned?: number
  semesters?: SemesterSummary[]
  study_plan: string[]
  preferences: Preferences
}

export interface Slot {
  weekday: Weekday
  start: string
  end: string
  room: string
}

export interface Section {
  id: string
  course_code: string
  kind: SectionKind
  number: string
  instructor: string
  capacity: number
  enrolled: number
  seats_left: number
  slots: Slot[]
  /** Lecture only: ids of the practices and labs SDU links to it. */
  children?: string[]
  fetched_at?: string | null
  /** Loaded with refresh=true, so the seat counts are first-hand. */
  forced?: boolean
}

export interface Course {
  code: string
  title: string
  credits: number
  kind: 'mandatory' | 'elective'
  department: string
  requires: string[]
  corequires: string[]
  prerequisites_known: boolean
  /** Prerequisites exactly as SDU lists them. */
  requisites_text?: string | null
  /** Curriculum semester, 1-based, and its study year. */
  semester?: number | null
  year?: number | null
  ects?: number | null
  theory_hours?: number | null
  practice_hours?: string | null
  elective_group?: string | null
  sections: Section[]
  /** True when lectures list their children; false allows any lecture x practice x lab. */
  links_known?: boolean
}

export interface CourseCheck {
  code: string
  eligible: boolean | null
  retake: boolean
  missing: string[]
  reason: string
}

export interface Conflict {
  a: string
  b: string
  weekday: Weekday
  start: string
  end: string
}

export interface PlanCheck {
  courses: CourseCheck[]
  conflicts: Conflict[]
  credits: number
  credit_limit: number
  over_limit: boolean
}

export interface Meeting {
  section_id: string
  course_code: string
  kind: SectionKind
  weekday: Weekday
  start: string
  end: string
  room: string
}

export interface VariantMetrics {
  early_days: number
  free_day_classes: number
  gaps: number
  tightest_section: string | null
  tightest_seats: number | null
}

export interface Variant {
  id: string
  section_ids: string[]
  meetings: Meeting[]
  metrics: VariantMetrics
  conflicts: Conflict[]
}

export interface BuildResult {
  variants: Variant[]
  unplaced: string[]
}

export interface Recommendation {
  code: string
  title: string
  credits: number
  score: number
  reasons: string[]
}

// ---------- semester planner (docs/plans/semester-planner-agent.md §4) ----------

export interface CurriculumRow {
  /** Course code; a slot row has a code like INF3XX. */
  code: string
  title: string
  /** Curriculum semester, 1-based. */
  semester: number
  kind: 'mandatory' | 'elective'
  is_slot: boolean
  slot_group: string | null
  credits: number
  ects: number | null
  /** Letter grade, or 'IP' while in progress. */
  grade: string | null
  passed: boolean
  in_progress: boolean
  /** The portal offers Choose on this row right now. */
  choosable: boolean
  /** Slot only: the course already picked in the portal cart. */
  selected_code: string | null
  requisites_text: string | null
}

export type TermMode = 'live' | 'preview'
export type Season = 'fall' | 'spring'

export interface Term {
  /** 's' + curriculum semester number, e.g. s5; independent of the date. */
  term_id: string
  semester: number
  season: Season
  year: number
  /** English fallback; the UI builds its own label from the fields. */
  label: string
  year_of_study: number
  mode: TermMode
  source: 'sdu' | 'demo'
  is_default: boolean
  in_window: boolean
}

export interface TermList {
  terms: Term[]
  default_term_id: string
}

export interface ElectiveOption {
  code: string
  title: string
  credits: number
  ects: number | null
  language: string | null
  available: boolean
}

export interface FreeDayPref {
  day: Weekday
  hard: boolean
}

export interface TimePref {
  /** HH:MM */
  time: string
  hard: boolean
}

export interface PlanPreferences {
  free_days: FreeDayPref[]
  earliest_start: TimePref | null
  latest_end: TimePref | null
  minimize_gaps: boolean
  /** Always a hard filter. */
  avoid_instructors: string[]
  /** A bonus, never a filter. */
  prefer_instructors: string[]
}

export type InterestTag =
  | 'ai_ml'
  | 'data'
  | 'web'
  | 'mobile'
  | 'security'
  | 'systems_networks'
  | 'graphics_games'
  | 'math'
  | 'business_management'
  | 'design_hci'
  | 'humanities'

/** Free form: '10', '10.30', '9:30'; the server normalizes it. */
export interface TimeInput {
  time: string
  hard?: boolean
}

export type PlanOp =
  | { op: 'add'; code: string }
  | { op: 'remove'; code: string; confirmed?: boolean }
  | { op: 'restore'; code: string }
  | { op: 'choose_elective'; slot: string; code: string }
  | { op: 'clear_elective'; slot: string }
  | { op: 'skip_slot'; slot: string }
  | { op: 'unskip_slot'; slot: string }
  | { op: 'pin'; section_id: string }
  | { op: 'unpin'; section_id: string }
  | {
      op: 'set_preferences'
      free_days?: FreeDayPref[] | null
      earliest_start?: TimeInput | null
      latest_end?: TimeInput | null
      minimize_gaps?: boolean | null
      avoid_instructors?: string[] | null
      prefer_instructors?: string[] | null
      interests?: InterestTag[] | null
      clear?: Array<
        | 'free_days'
        | 'earliest_start'
        | 'latest_end'
        | 'avoid_instructors'
        | 'prefer_instructors'
        | 'interests'
      >
    }

export type OpStatus = 'applied' | 'rejected' | 'needs_confirmation' | 'unchanged'

export interface OpResult {
  op: string
  /** The course code, slot or section the op was about. */
  ref: string
  status: OpStatus
  /** Rejection code, e.g. not_eligible, already_in_plan. */
  reason: string | null
  message: string
  confirm_id: string | null
}

export interface PlanOpsRequest {
  expected_version: number
  ops: PlanOp[]
}

export type IssueCode =
  | 'not_eligible'
  | 'timetable_conflict'
  | 'slot_unchosen'
  | 'over_credit_limit'
  | 'no_sections'
  | 'electives_unavailable'
  | 'unplaced'
  | 'section_full'
  | 'section_gone'
  | 'pinned_full'
  | 'registered_section_unknown'
  | 'final_outdated'
  | 'prereq_unknown'
  | 'slot_skipped'
  | 'mandatory_excluded'
  | 'seats_unverified'
export type IssueSeverity = 'blocking' | 'warning' | 'info'

export interface PlanIssue {
  code: IssueCode
  severity: IssueSeverity
  ref: string | null
  message: string
}

export type Stage = 'courses' | 'timetable' | 'final'

export interface PenaltyItem {
  signal:
    | 'soft_free_day'
    | 'soft_early_start'
    | 'soft_late_end'
    | 'gap'
    | 'missed_instructor'
    | 'low_seats'
    | 'changed_section'
  weight: number
  count: number
  ref: string | null
}

export interface TimetableMetrics {
  gaps: number
  days: Weekday[]
  earliest_start: string | null
  latest_end: string | null
  min_seats: number | null
}

export interface Timetable {
  /** A, B or C for alternatives; 'current' for the plan's timetable. */
  id: string
  section_ids: string[]
  /** Includes the registered sections' meetings. */
  meetings: Meeting[]
  penalty: number
  breakdown: PenaltyItem[]
  metrics: TimetableMetrics
  /** fewest_gaps, fewest_days, free_day:<day>, starts_latest, most_seats, best_match or alternative. */
  labels: string[]
  full_sections: string[]
}

export interface Unplaced {
  code: string
  reason: 'no_sections' | 'filtered' | 'conflict' | 'search_limit'
  filters: string[]
  conflicts_with: string[]
}

export interface Relaxation {
  kind: 'free_day' | 'earliest_start' | 'latest_end' | 'avoid_instructor' | 'pin'
  ref: string
  cost: number
  section_ids: string[]
}

export interface Drop {
  code: string
  slot: string | null
}

export interface Diagnostics {
  no_choice: Unplaced[]
  incompatible_pairs: Array<[string, string]>
  relaxations: Relaxation[]
  drops: Drop[]
  search_complete: boolean
}

export interface Backup {
  for_section: string
  section_ids: string[]
  replaces: string[]
  seats_left: number
}

export interface RepairProposal {
  id: string
  base_section_ids: string[]
  section_ids: string[]
  replaced: Record<string, string[]>
  reasons: Record<string, 'full' | 'gone'>
  unresolved: string[]
  /** Kind of each section in reasons, when known. */
  kinds: Record<string, SectionKind>
}

export interface BuildOutcome {
  /** Best first; one unless mode is alternatives. */
  timetables: Timetable[]
  unplaced: Unplaced[]
  diagnostics: Diagnostics | null
  search_complete: boolean
}

export interface AlternativeRef {
  id: string
  section_ids: string[]
  labels: string[]
}

export interface ChecklistRow {
  section_id: string
  course_code: string
  kind: SectionKind
  slots: Slot[]
  instructor: string
  seats_left: number | null
  /** Already registered in the portal: shown checked, no backups. */
  registered: boolean
  backups: Backup[]
}

export interface FinalSnapshot {
  /** Riskiest (fewest seats) first; registered rows last. */
  rows: ChecklistRow[]
  seats_at: string
  done: string[]
  outdated: boolean
}

export type CourseStatus =
  'available' | 'locked' | 'prereq_unknown' | 'retake' | 'no_sections' | 'registered'
export type CourseSource =
  'mandatory' | 'registered' | 'slot' | 'retake' | 'debt' | 'ahead' | 'added'
export type CandidateKind = 'retake' | 'debt' | 'earlier' | 'ahead' | 'elective'

export interface PlanCourse {
  code: string
  title: string
  credits: number
  source: CourseSource
  status: CourseStatus
  reason: string
  slot: string | null
}

export interface PlanSlot {
  code: string
  group: string | null
  credits: number
  choice: string | null
  choice_from: 'plan' | 'portal' | null
  skipped: boolean
}

export interface PlanCandidate {
  code: string
  title: string
  credits: number
  kind: CandidateKind
  semester: number
  /** Not choosable now; the portal decides. */
  check_in_portal: boolean
}

export interface PlanView {
  term: Term
  /** Last forced seat refresh; null means not verified. */
  seats_checked_at: string | null
  credits: number
  credit_limit: number
  credit_limit_source: 'account'
  courses: PlanCourse[]
  slots: PlanSlot[]
  candidates: PlanCandidate[]
  excluded: string[]
  preferences: PlanPreferences
  interests: InterestTag[]
  timetable: Timetable | null
  unplaced: Unplaced[]
  search_complete: boolean
  alternatives: AlternativeRef[]
  issues: PlanIssue[]
  stage: Stage
  /** Up to 3: choose_elective:<slot>, decide_retake:<code>, resolve_issue:<code>, show_timetable, show_alternatives, finalize, refresh_seats. */
  next_actions: string[]
  repair: RepairProposal | null
  final: FinalSnapshot | null
  version: number
}

export interface PlanOpsResult {
  view: PlanView
  results: OpResult[]
}

export interface Signal {
  name: 'interest' | 'fits_unchanged' | 'unlocks' | 'seats_open' | 'low_seats'
  weight: number
  detail: string
}

export interface ElectiveFacts {
  code: string
  title: string
  credits: number
  ects: number | null
  language: string | null
  /** null: prerequisites could not be read. */
  eligible: boolean | null
  reason: string
  has_sections: boolean
  seats_left: number
  fits: boolean
  fits_unchanged: boolean
  unlocks: string[]
  tags: InterestTag[]
  signals: Signal[]
  score: number
}

export interface ElectiveOptionsView {
  slot: string
  ranked: ElectiveFacts[]
  unavailable: ElectiveFacts[]
}

export interface FinalizeResult {
  status: 'done' | 'blocked' | 'needs_confirmation' | 'repair_needed'
  issues: PlanIssue[]
  repair: RepairProposal | null
  final: FinalSnapshot | null
}

export type ToolName =
  | 'get_student_context'
  | 'get_available_courses'
  | 'get_course_details'
  | 'get_prerequisites'
  | 'check_eligibility'
  | 'check_selection'
  | 'explain_locked_course'
  | 'get_recommendation_candidates'
  | 'recommend_courses'
  | 'detect_conflicts'
  | 'build_timetable'
  | 'update_preferences'
  | 'ask_question'
export type ToolStatus = 'running' | 'ok' | 'insufficient_data' | 'error'

export interface ToolTrace {
  id: string
  name: ToolName
  status: ToolStatus
  note: string
}

export interface QuestionOption {
  id: string
  label: string
  meta: string
}

export interface Question {
  id: string
  title: string
  options: QuestionOption[]
  multi: boolean
}

export type Card =
  | {
      kind: 'plan'
      data: {
        courses: {
          code: string
          title: string
          credits: number
          kind: 'mandatory' | 'elective'
          retake: boolean
        }[]
        credits: number
        credit_limit: number
      }
    }
  | { kind: 'course'; data: Course }
  | {
      kind: 'locked'
      data: {
        code: string
        chain: { code: string; state: 'passed' | 'planned' | 'locked'; grade?: string }[]
      }
    }
  | {
      kind: 'recommend'
      data: { items: Recommendation[]; credits_after?: number; credit_limit: number }
    }
  | {
      kind: 'conflict'
      data: {
        conflicts: Conflict[]
        suggestion?: { section_id: string; label: string; seats_left: number }
      }
    }
  | { kind: 'preferences'; data: Preferences }
  | { kind: 'variants'; data: { variants: Variant[] } }
  | { kind: 'saved'; data: { variant: Variant } }
  | { kind: 'missing_data'; data: { what: 'transcript' } }

export interface Message {
  id: string
  role: 'user' | 'assistant'
  text: string
  tools: ToolTrace[]
  cards: Card[]
  question: Question | null
  created_at: string
}

export interface ChatSummary {
  id: string
  title: string
  meta: string
  updated_at: string
}

export interface SavedPlan {
  variant: Variant
  saved_at: string
}

export interface Chat {
  id: string
  title: string
  messages: Message[]
  variants: Variant[]
  saved: SavedPlan | null
}

export interface SendMessage {
  text: string
  answer?: Record<string, string[]>
}

export interface ApiErrorBody {
  error: string
  message: string
}

/** Frames of the chat WebSocket /api/chats/{id}/ws. */
export type StreamEvent =
  | { event: 'tool'; data: ToolTrace }
  | { event: 'delta'; data: { text: string } }
  | { event: 'card'; data: Card }
  | { event: 'question'; data: Question }
  | { event: 'variants'; data: { variants: Variant[] } }
  | { event: 'done'; data: Message }
  | { event: 'error'; data: ApiErrorBody }
