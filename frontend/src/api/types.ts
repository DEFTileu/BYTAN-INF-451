// Mirror of server/bytan/schemas.py. Change both together.

export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat'
export type SectionKind = 'lecture' | 'practice' | 'lab'
export type Language = 'en' | 'ru' | 'kk'
export type Theme = 'system' | 'light' | 'dark'

export interface Credentials {
  email: string
  password: string
}

export interface AdminCourse {
  code: string
  title: string
  credits: number
}

export type AdminCourseUpdate = Partial<Pick<AdminCourse, 'title' | 'credits'>>

export interface RegistrationWindow {
  is_open: boolean
}

export interface DemoDataMode {
  enabled: boolean
}

export interface AdminUser {
  id: string
  email: string
  first_name: string
  last_name: string
  source: 'email' | 'sdu'
  program: string
  year: number | null
  created_at: string
  /** Latest sign-in refresh, sent message or plan save. */
  last_active_at: string | null
  chats: number
  /** Messages the student sent. */
  messages: number
  /** Undo-log steps kept, at most 20 per plan. */
  plan_steps: number
}

/** Titles are left out: BYTAN names a chat after the student's first message. */
export interface AdminChat {
  id: string
  /** Messages the student sent. */
  messages: number
  updated_at: string
}

export interface AdminPlan {
  term_id: string
  /** Set for a chat's own plan, null for the semester plan. */
  chat_id: string | null
  demo: boolean
  version: number
  updated_at: string
  /** Kept undo-log steps, oldest first. */
  steps: LastStep[]
}

export interface AdminActivity {
  kind: 'sign_in' | 'message'
  at: string
  chat_id: string | null
}

export interface AdminUserDetail {
  user: AdminUser
  chats: AdminChat[]
  plans: AdminPlan[]
  /** Newest first, at most 100. */
  activity: AdminActivity[]
}

export interface Me {
  is_admin: boolean
  demo_data: boolean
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

/** The values the offered courses have. A list is empty when the data carries nothing to filter by. */
export interface CatalogFilters {
  credits: number[]
  /** Days on which at least one section meets, Monday first. */
  weekdays: Weekday[]
  kinds: Course['kind'][]
  /** Empty for SDU accounts: SDU does not publish a department. */
  departments: string[]
  /** The elective groups (study-plan slot groups) the electives belong to. */
  elective_groups: string[]
}

/**
 * What the list cannot show: `electives_not_listed` (the source lists no options for an open slot yet),
 * `electives_unavailable` and `sections_unavailable` (they failed to load; asking again retries).
 */
export type CatalogNotice =
  'electives_not_listed' | 'electives_unavailable' | 'sections_unavailable'

/** The course catalog page: the courses of the semester the student is planning, narrowed by the query. */
export interface CatalogView {
  /** The student's program; every course listed is on its study plan. Empty when unknown. */
  program: string
  /** Courses offered before any filter. */
  total: number
  /** By code; sections lecture, practice, lab, each by number. */
  courses: Course[]
  filters: CatalogFilters
  notices: CatalogNotice[]
}

/** The UI localises by `reason_code` and `params`; `reason` is the English fallback. */
export type ReasonCode =
  | 'open'
  | 'retake_open'
  | 'already_passed'
  | 'in_progress'
  | 'missing_prereq'
  | 'missing_coreq'
  | 'prereq_unknown'
  | 'no_course_data'
  | 'registered'
  | 'no_sections'
  | 'provisional'
  | 'not_offered'
  | 'retake_failed'
  | 'debt_open'
  | 'earlier_open'
  | 'ahead_open'
  | 'elective_open'
  | 'option_unavailable'

export interface CourseCheck {
  code: string
  eligible: boolean | null
  retake: boolean
  missing: string[]
  /** Prerequisites in progress in an earlier semester, counted as met for now. */
  provisional_for: string[]
  reason: string
  reason_code: ReasonCode
  /** Values for the localised text, e.g. codes, grade. */
  params: Record<string, string>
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

/** Times for one weekday; for that day a bound it names replaces the plan-wide one. */
export interface DayWindowPref {
  day: Weekday
  /** HH:MM */
  earliest_start: string | null
  /** HH:MM */
  latest_end: string | null
  /** A hard window filters sections; a soft one costs points. */
  hard: boolean
  /** A small penalty (at most 2 for the whole timetable), not a filter: early prefers the day's classes earlier, late later. */
  bias: 'early' | 'late' | null
}

export interface PlanPreferences {
  free_days: FreeDayPref[]
  /** At most one per day. */
  day_windows: DayWindowPref[]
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

/** Times are free form like TimeInput: '10', '10.30', '9:30'. */
export interface DayWindowInput {
  day: Weekday
  earliest_start?: string | null
  latest_end?: string | null
  hard?: boolean
  bias?: 'early' | 'late' | null
}

export type PlanOp =
  | { op: 'add'; code: string }
  | { op: 'remove'; code: string }
  | { op: 'restore'; code: string }
  | { op: 'choose_elective'; slot: string; code: string }
  | { op: 'clear_elective'; slot: string }
  | { op: 'skip_slot'; slot: string }
  | { op: 'unskip_slot'; slot: string }
  | { op: 'pin'; section_id: string }
  | { op: 'unpin'; section_id: string }
  | { op: 'dismiss_repair'; proposal_id: string }
  | { op: 'set_registered'; code: string; section_ids: string[] }
  | {
      op: 'set_preferences'
      free_days?: FreeDayPref[] | null
      earliest_start?: TimeInput | null
      latest_end?: TimeInput | null
      /** Replaces the whole list; a day listed twice keeps its last entry. */
      day_windows?: DayWindowInput[] | null
      minimize_gaps?: boolean | null
      avoid_instructors?: string[] | null
      prefer_instructors?: string[] | null
      interests?: InterestTag[] | null
      clear?: Array<
        | 'free_days'
        | 'earliest_start'
        | 'latest_end'
        | 'day_windows'
        | 'avoid_instructors'
        | 'prefer_instructors'
        | 'interests'
      >
    }

export type OpStatus = 'applied' | 'rejected' | 'needs_confirmation' | 'unchanged'

export type OpName =
  | 'add'
  | 'remove'
  | 'restore'
  | 'choose_elective'
  | 'clear_elective'
  | 'skip_slot'
  | 'unskip_slot'
  | 'pin'
  | 'unpin'
  | 'set_preferences'
  | 'dismiss_repair'
  | 'set_registered'
  | 'select_alternative'
  | 'apply_repair'

export type OpReason =
  | 'already_in_plan'
  | 'not_in_curriculum'
  | 'already_passed'
  | 'in_progress'
  | 'not_eligible'
  | 'not_in_plan'
  | 'registered'
  | 'mandatory'
  | 'not_excluded'
  | 'unknown_slot'
  | 'electives_unavailable'
  | 'not_an_option'
  | 'unknown_section'
  | 'preview_term'
  | 'invalid_time'
  | 'unknown_alternative'
  | 'stale_proposal'
  | 'unknown_proposal'
  | 'student_only'
  | 'not_registered'
  | 'not_a_bundle'
  | 'option_unavailable'
  | 'provisional'

export interface OpResult {
  op: OpName
  /** The course code, slot or section the op was about. */
  ref: string
  status: OpStatus
  /** Why it was rejected or needs confirmation; the UI localises by this code. */
  reason: OpReason | null
  /** Values for the localised reason, e.g. codes. */
  params: Record<string, string>
  /** English fallback. */
  message: string
  /**
   * needs_confirmation: id of the deferred op, e.g. remove:INF351. The server asks the student with a card;
   * only the student's own click on it (a remove sent as the student) applies it. The assistant never confirms.
   */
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
  | 'preview_term'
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
    | 'early_bias'
    | 'late_bias'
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
  reason: 'no_sections' | 'filtered' | 'conflict' | 'search_limit' | 'not_built'
  filters: string[]
  conflicts_with: string[]
}

export interface Relaxation {
  kind: 'free_day' | 'earliest_start' | 'latest_end' | 'day_window' | 'avoid_instructor' | 'pin'
  /** fri, 10:00, an instructor name or a section id; day_window: the weekday. */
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
  /** Includes the registered sections' meetings. */
  meetings: Meeting[]
  metrics: TimetableMetrics | null
  penalty: number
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
  /** The section vanished from the SDU data; the row stays so the student sees the gap. */
  gone: boolean
  backups: Backup[]
}

export interface FinalSnapshot {
  /** Riskiest first: vanished sections, then fewest seats; registered rows last. */
  rows: ChecklistRow[]
  seats_at: string
  done: string[]
  outdated: boolean
}

export type CourseStatus =
  | 'available'
  | 'provisional'
  | 'locked'
  | 'prereq_unknown'
  | 'retake'
  | 'no_sections'
  | 'registered'
export type CourseSource =
  'mandatory' | 'registered' | 'slot' | 'retake' | 'debt' | 'ahead' | 'added'
export type CandidateKind = 'retake' | 'debt' | 'earlier' | 'ahead' | 'elective'

export interface PrereqRef {
  code: string
  title: string
}

export interface PlanCourse {
  code: string
  title: string
  credits: number
  source: CourseSource
  status: CourseStatus
  /** English fallback; localise by reason_code and params. */
  reason: string
  reason_code: ReasonCode
  params: Record<string, string>
  /** Prerequisites the student has not passed. */
  missing: PrereqRef[]
  /** Prerequisites in progress that this course depends on. */
  provisional_for: PrereqRef[]
  slot: string | null
}

export interface PlanSlot {
  /** The plan's key for the slot: the row code, or '<code>#2' for a repeat; '<code>@<semester>' for another semester's slot. */
  code: string
  group: string | null
  semester: number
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
  /** Slot rows only: the key to pass to choose_elective. */
  slot_key: string | null
  /** Not choosable now; the portal decides. */
  check_in_portal: boolean
  /** English fallback; localise by reason_code and params. */
  reason: string
  reason_code: ReasonCode
  params: Record<string, string>
}

export interface ExcludedCourse {
  code: string
  title: string
  credits: number
  source: CourseSource
}

export type StepCode =
  | 'add'
  | 'remove'
  | 'restore'
  | 'choose_elective'
  | 'clear_elective'
  | 'skip_slot'
  | 'unskip_slot'
  | 'pin'
  | 'unpin'
  | 'set_preferences'
  | 'dismiss_repair'
  | 'set_registered'
  | 'select_alternative'
  | 'apply_repair'
  | 'note'

/** One change of a history step; localise by code and params (note: params.text is free text). */
export interface StepItem {
  code: StepCode
  /** add/remove/restore: code; choose_elective: slot, code; clear/skip/unskip: slot; pin/unpin: section; set_registered: code; select_alternative: id. */
  params: Record<string, string>
}

export interface LastStep {
  actor: 'student' | 'assistant' | 'system'
  /** What the step did, one item per change. */
  items: StepItem[]
  /** English fallback, e.g. '+INF271; fri free'. */
  summary: string
}

export interface SectionBundle {
  section_ids: string[]
  sections: Section[]
  /** The fewest seats among the bundle's sections. */
  seats_left: number
  /** This is what the timetable (or the registration) holds now. */
  current: boolean
  /** It fits around the rest of the timetable and the registered sections, as is. */
  fits: boolean
  /** Every pin of the course is in it, and there is at least one. */
  pinned: boolean
}

/** What the section picker and 'pin' from a grid click need: every combination the portal accepts. */
export interface CourseSections {
  code: string
  title: string
  links_known: boolean
  bundles: SectionBundle[]
  /** Section ids the student is registered in. */
  registered: string[]
  /** The student's pins of this course. */
  pins: string[]
}

/** What one request changed, for the chat chips and the pane. */
export interface PlanDiff {
  courses_added: string[]
  courses_removed: string[]
  sections_added: string[]
  sections_removed: string[]
  credits_before: number
  credits_after: number
}

/** One course outside the plan view: facts, the verdict (provisional rule applied), what it unlocks, sections. */
export interface CourseFacts {
  code: string
  title: string
  credits: number
  ects: number | null
  kind: 'mandatory' | 'elective'
  department: string
  semester: number | null
  requisites_text: string | null
  prerequisites_known: boolean
  requires: PrereqRef[]
  corequires: PrereqRef[]
  /** Courses that need this one and are not passed yet. */
  unlocks: PrereqRef[]
  in_plan: boolean
  source: CourseSource | null
  /** null: prerequisites could not be read. */
  eligible: boolean | null
  /** English fallback; localise by reason_code and params. */
  reason: string
  reason_code: ReasonCode
  params: Record<string, string>
  missing: PrereqRef[]
  provisional_for: PrereqRef[]
  /** Only for a curriculum row with no course record: what the row itself says. */
  row_status?: 'passed' | 'failed' | 'in_progress' | 'planned' | null
  sections: CourseSections | null
}

export interface SeatChange {
  section_id: string
  seats_before: number
  seats_after: number
}

export interface SeatRefresh {
  view: PlanView
  /** Seat counts of the plan's courses' sections that moved with this refresh. */
  changed: SeatChange[]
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
  excluded: ExcludedCourse[]
  /** Section ids the student pinned. */
  pins: string[]
  /** Course -> section ids the student is registered in. */
  registered: Record<string, string[]>
  preferences: PlanPreferences
  interests: InterestTag[]
  timetable: Timetable | null
  unplaced: Unplaced[]
  search_complete: boolean
  /** Why the timetable cannot be built and what could give; set when something is unplaced. */
  diagnostics: Diagnostics | null
  alternatives: AlternativeRef[]
  issues: PlanIssue[]
  stage: Stage
  /** Up to 3: choose_elective:<slot>, decide_retake:<code>, resolve_issue:<code>, show_timetable, show_alternatives, finalize, refresh_seats. */
  next_actions: string[]
  repair: RepairProposal | null
  final: FinalSnapshot | null
  can_undo: boolean
  last_step: LastStep | null
  version: number
}

export interface PlanOpsResult {
  view: PlanView
  results: OpResult[]
  diff: PlanDiff
}

export interface Signal {
  name: 'interest' | 'fits_unchanged' | 'unlocks' | 'seats_open' | 'low_seats'
  weight: number
  /** English fallback. */
  detail: string
  /** interest: tag; unlocks: course. */
  params: Record<string, string>
}

export interface ElectiveFacts {
  code: string
  title: string
  credits: number
  ects: number | null
  language: string | null
  /** null: prerequisites could not be read. */
  eligible: boolean | null
  /** English fallback; localise by reason_code and params. */
  reason: string
  reason_code: ReasonCode
  params: Record<string, string>
  provisional_for: string[]
  has_sections: boolean
  seats_left: number
  fits: boolean
  /** It fits around the current timetable as is, with the slot's current choice taken out. */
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

export interface SelectAlternativeRequest {
  alternative_id: string
  expected_version?: number | null
}

export interface RepairRequest {
  proposal_id: string
  expected_version?: number | null
}

export interface FinalizeRequest {
  confirmed?: boolean
  expected_version?: number | null
}

export interface FinalizeResponse {
  result: FinalizeResult
  view: PlanView
}

export interface ChecklistRequest {
  /** Section ids the student ticked. */
  done: string[]
}

/** The 409 body: the plan moved on since the client's expected_version; here is the fresh view. */
export interface PlanConflict {
  error: 'version_conflict'
  message: string
  view: PlanView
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

export interface ChatCreate {
  isolated_plan?: boolean
}

export interface SavedPlan {
  variant: Variant
  saved_at: string
}

export interface Chat {
  id: string
  title: string
  isolated_plan?: true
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
