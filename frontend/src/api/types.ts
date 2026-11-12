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
