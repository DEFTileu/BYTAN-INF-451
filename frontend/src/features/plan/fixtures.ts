import type {
  AlternativeRef,
  Backup,
  CandidateKind,
  ChecklistRow,
  CourseFacts,
  CourseSections,
  ElectiveFacts,
  ElectiveOptionsView,
  ExcludedCourse,
  FinalSnapshot,
  LastStep,
  Meeting,
  OpResult,
  PlanCandidate,
  PlanCourse,
  PlanOpsResult,
  PlanPreferences,
  PlanSlot,
  PlanView,
  PrereqRef,
  Section,
  SectionBundle,
  SeatChange,
  SectionKind,
  StepItem,
  Term,
  TermList,
  Timetable,
  TimetableMetrics,
  Weekday,
} from '@/api/types'
import { dayIndex } from '@/features/timetable/layout'
import { toMinutes } from '@/lib/periods'

import type { PlanPaneStatus } from './types'

/** The clock the fixtures are written against. */
export const NOW = new Date('2027-08-20T09:30:00Z')
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60000).toISOString()

// ---------- terms ----------

const term = (semester: number, over: Partial<Term> = {}): Term => ({
  term_id: `s${semester}`,
  semester,
  season: semester % 2 === 1 ? 'fall' : 'spring',
  year: semester % 2 === 1 ? 2027 + (semester - 5) / 2 : 2028 + (semester - 6) / 2,
  label: '',
  year_of_study: Math.ceil(semester / 2),
  mode: 'live',
  source: 'sdu',
  is_default: false,
  in_window: false,
  ...over,
})

const S5 = term(5, { is_default: true, in_window: true })
const S6 = term(6, { mode: 'preview' })
const S7 = term(7, { mode: 'preview' })
export const TERMS: TermList = { terms: [S5, S6, S7], default_term_id: 's5' }
const DEMO_TERMS: TermList = {
  terms: [S5, S6, S7].map((x) => ({ ...x, source: 'demo' as const })),
  default_term_id: 's5',
}

// ---------- building blocks ----------

const PREFS: PlanPreferences = {
  free_days: [],
  day_windows: [],
  earliest_start: null,
  latest_end: null,
  minimize_gaps: true,
  avoid_instructors: [],
  prefer_instructors: [],
}
const FRI_AND_TEN: PlanPreferences = {
  ...PREFS,
  free_days: [{ day: 'fri', hard: true }],
  earliest_start: { time: '10:00', hard: true },
}

const meeting = (
  section_id: string,
  kind: SectionKind,
  weekday: Weekday,
  start: string,
  end: string,
  room: string,
): Meeting => ({
  section_id,
  course_code: section_id.split('-')[0] ?? '',
  kind,
  weekday,
  start,
  end,
  room,
})

const INF361_P2 = meeting('INF361-02P', 'practice', 'thu', '15:30', '17:20', 'C-110')
const INF351_N2 = meeting('INF351-02N', 'lecture', 'tue', '15:30', '17:20', 'C-202')
const INF351_P3 = meeting('INF351-03P', 'practice', 'thu', '15:30', '17:20', 'B-110')
const INF361_N2 = meeting('INF361-02N', 'lecture', 'wed', '13:30', '15:20', 'C-306')
const INF361_P3 = meeting('INF361-03P', 'practice', 'tue', '13:30', '15:20', 'C-109')
const INF357_N = meeting('INF357-01N', 'lecture', 'tue', '13:30', '15:20', 'D-101')

const INF351_N = meeting('INF351-01N', 'lecture', 'mon', '10:30', '12:20', 'C-201')
const INF351_P = meeting('INF351-02P', 'practice', 'wed', '13:30', '15:20', 'B-204')
const MAT271_N = meeting('MAT271-01N', 'lecture', 'tue', '10:30', '12:20', 'A-105')
const MAT271_P = meeting('MAT271-01P', 'practice', 'thu', '13:30', '15:20', 'A-108')
const INF361_N = meeting('INF361-01N', 'lecture', 'mon', '13:30', '15:20', 'C-305')
const INF361_P = meeting('INF361-01P', 'practice', 'tue', '13:30', '15:20', 'C-107')
const INF271_N = meeting('INF271-01N', 'lecture', 'wed', '10:30', '12:20', 'C-201')
const INF271_P = meeting('INF271-02P', 'practice', 'thu', '10:30', '12:20', 'B-204')
const INF353_N = meeting('INF353-01N', 'lecture', 'wed', '10:30', '11:20', 'C-104')

const clock =
  (pick: (a: string, b: string) => string) => (meetings: Meeting[], key: 'start' | 'end') =>
    meetings.map((m) => m[key]).reduce(pick)

function metricsOf(meetings: Meeting[], gaps = 1, min_seats: number | null = 5): TimetableMetrics {
  return {
    gaps,
    days: [...new Set(meetings.map((m) => m.weekday))].sort((a, b) => dayIndex(a) - dayIndex(b)),
    earliest_start: meetings.length
      ? clock((a, b) => (toMinutes(a) <= toMinutes(b) ? a : b))(meetings, 'start')
      : null,
    latest_end: meetings.length
      ? clock((a, b) => (toMinutes(a) >= toMinutes(b) ? a : b))(meetings, 'end')
      : null,
    min_seats,
  }
}

const sectionsOf = (meetings: Meeting[]) => [...new Set(meetings.map((m) => m.section_id))]

function timetable(meetings: Meeting[], over: Partial<Timetable> = {}): Timetable {
  return {
    id: 'current',
    section_ids: sectionsOf(meetings),
    meetings,
    penalty: 0,
    breakdown: [],
    metrics: metricsOf(meetings),
    labels: ['best_match'],
    full_sections: [],
    ...over,
  }
}

function alternative(
  id: string,
  meetings: Meeting[],
  labels: string[],
  gaps: number,
  min_seats: number | null,
  penalty: number,
): AlternativeRef {
  return {
    id,
    section_ids: sectionsOf(meetings),
    labels,
    meetings,
    metrics: metricsOf(meetings, gaps, min_seats),
    penalty,
  }
}

const step = (actor: LastStep['actor'], summary: string, ...items: StepItem[]): LastStep => ({
  actor,
  items,
  summary,
})
const CHOOSE_INF361: StepItem = {
  code: 'choose_elective',
  params: { slot: 'INF3XX', code: 'INF361' },
}

const INF271_REF: PrereqRef = { code: 'INF271', title: 'Operating Systems' }
const INF353_REF: PrereqRef = { code: 'INF353', title: 'Information Security' }
const INF355: PrereqRef = { code: 'INF355', title: 'Computer Architecture' }

const course = (
  code: string,
  title: string,
  credits: number,
  over: Partial<PlanCourse> = {},
): PlanCourse => ({
  code,
  title,
  credits,
  source: 'mandatory',
  status: 'available',
  reason: 'Open to you',
  reason_code: 'open',
  params: {},
  missing: [],
  provisional_for: [],
  slot: null,
  ...over,
})

const INF351 = course('INF351', 'Project Management', 6)
const MAT271 = course('MAT271', 'Probability and Statistics', 6)
const INF361 = (over: Partial<PlanCourse> = {}) =>
  course('INF361', 'Machine Learning', 6, { source: 'slot', slot: 'INF3XX', ...over })
const INF271_RETAKE = course('INF271', 'Operating Systems', 6, {
  source: 'retake',
  status: 'retake',
  reason: 'Retake: you can register again',
  reason_code: 'retake_open',
})
const INF353_REGISTERED = course('INF353', 'Information Security', 3, {
  source: 'registered',
  status: 'registered',
  reason: 'You are registered for it in the portal',
  reason_code: 'registered',
})

const SLOT_OPEN: PlanSlot = {
  code: 'INF3XX',
  group: 'Technical elective',
  semester: 5,
  credits: 6,
  choice: null,
  choice_from: null,
  skipped: false,
}
const SLOT_CHOSEN: PlanSlot = { ...SLOT_OPEN, choice: 'INF361', choice_from: 'plan' }

const WHY: Record<
  CandidateKind,
  (semester: number) => Pick<PlanCandidate, 'reason' | 'reason_code' | 'params'>
> = {
  retake: () => ({
    reason: 'Failed earlier; you can take it again',
    reason_code: 'retake_failed',
    params: {},
  }),
  debt: (n) => ({
    reason: `Not taken in semester ${n}`,
    reason_code: 'debt_open',
    params: { semester: String(n) },
  }),
  earlier: (n) => ({
    reason: `From semester ${n}, before the one you are planning`,
    reason_code: 'earlier_open',
    params: { semester: String(n) },
  }),
  ahead: (n) => ({
    reason: `From semester ${n}, open in the portal now`,
    reason_code: 'ahead_open',
    params: { semester: String(n) },
  }),
  elective: () => ({
    reason: 'An elective of this semester',
    reason_code: 'elective_open',
    params: {},
  }),
}

const candidate = (
  code: string,
  title: string,
  credits: number,
  kind: CandidateKind,
  semester: number,
  over: Partial<PlanCandidate> = {},
): PlanCandidate => ({
  code,
  title,
  credits,
  kind,
  semester,
  slot_key: null,
  check_in_portal: false,
  ...WHY[kind](semester),
  ...over,
})

const RETAKE_INF271 = candidate('INF271', 'Operating Systems', 6, 'retake', 4)
const CANDIDATES: PlanCandidate[] = [
  RETAKE_INF271,
  candidate('HUM101', 'History of Kazakhstan', 3, 'debt', 2, { check_in_portal: true }),
  candidate('INF2XX', 'Free elective', 3, 'debt', 3, { slot_key: 'INF2XX@3' }),
  candidate('INF481', 'Distributed Systems', 6, 'ahead', 7, { check_in_portal: true }),
]

const HUM201: ExcludedCourse = {
  code: 'HUM201',
  title: 'Kazakh Language',
  credits: 3,
  source: 'mandatory',
}

function view(over: Partial<PlanView>): PlanView {
  return {
    term: S5,
    seats_checked_at: null,
    credits: 12,
    credit_limit: 21,
    credit_limit_source: 'account',
    courses: [],
    slots: [],
    candidates: [],
    excluded: [],
    pins: [],
    registered: {},
    preferences: PREFS,
    interests: [],
    timetable: null,
    unplaced: [],
    search_complete: true,
    diagnostics: null,
    alternatives: [],
    issues: [],
    stage: 'courses',
    next_actions: [],
    repair: null,
    final: null,
    can_undo: false,
    last_step: null,
    version: 1,
    ...over,
  }
}

// ---------- elective options ----------

const facts = (
  over: Partial<ElectiveFacts> & Pick<ElectiveFacts, 'code' | 'title'>,
): ElectiveFacts => ({
  credits: 6,
  ects: 6,
  language: 'English',
  eligible: true,
  reason: 'Open to you',
  reason_code: 'open',
  params: {},
  provisional_for: [],
  has_sections: true,
  seats_left: 14,
  fits: true,
  fits_unchanged: true,
  unlocks: [],
  tags: [],
  signals: [],
  score: 0,
  ...over,
})

export const ELECTIVE_OPTIONS: ElectiveOptionsView = {
  slot: 'INF3XX',
  ranked: [
    facts({
      code: 'INF361',
      title: 'Machine Learning',
      seats_left: 9,
      tags: ['ai_ml'],
      signals: [
        { name: 'interest', weight: 2, detail: 'ai_ml', params: { tag: 'ai_ml' } },
        { name: 'fits_unchanged', weight: 3, detail: '', params: {} },
        { name: 'unlocks', weight: 1, detail: 'INF462', params: { course: 'INF462' } },
        { name: 'seats_open', weight: 1, detail: '', params: {} },
      ],
      score: 7,
    }),
    facts({
      code: 'INF362',
      title: 'Web Development',
      language: 'Russian',
      seats_left: 22,
      reason: 'Open to you if you pass INF355',
      reason_code: 'provisional',
      params: { codes: 'INF355' },
      provisional_for: ['INF355'],
      signals: [
        { name: 'fits_unchanged', weight: 3, detail: '', params: {} },
        { name: 'seats_open', weight: 1, detail: '', params: {} },
      ],
      score: 4,
    }),
    facts({
      code: 'INF364',
      title: 'Computer Security',
      eligible: null,
      reason: "BYTAN can't confirm the prerequisites for this course",
      reason_code: 'prereq_unknown',
      params: { requisites: '' },
      seats_left: 2,
      fits: false,
      fits_unchanged: false,
      signals: [{ name: 'low_seats', weight: -1, detail: '', params: {} }],
      score: -1,
    }),
  ],
  unavailable: [
    facts({
      code: 'INF365',
      title: 'Computer Graphics',
      eligible: false,
      reason: "Needs MAT281, which you haven't passed yet",
      reason_code: 'missing_prereq',
      params: { codes: 'MAT281' },
      seats_left: 12,
    }),
  ],
}

// ---------- checklist ----------

const row = (
  section_id: string,
  kind: SectionKind,
  weekday: Weekday,
  start: string,
  end: string,
  room: string,
  instructor: string,
  seats_left: number | null,
  backups: Backup[] = [],
  registered = false,
  gone = false,
): ChecklistRow => ({
  section_id,
  course_code: section_id.split('-')[0] ?? '',
  kind,
  slots: [{ weekday, start, end, room }],
  instructor,
  seats_left,
  registered,
  gone,
  backups,
})

const CHECKLIST_ROWS: ChecklistRow[] = [
  row('INF361-01P', 'practice', 'tue', '13:30', '15:20', 'C-107', 'A. Nurlan', 2, [
    {
      for_section: 'INF361-01P',
      section_ids: ['INF361-02P'],
      replaces: ['INF361-01P'],
      seats_left: 11,
    },
  ]),
  row('MAT271-01P', 'practice', 'thu', '13:30', '15:20', 'A-108', 'D. Sarsen', 5, [
    {
      for_section: 'MAT271-01P',
      section_ids: ['MAT271-02P'],
      replaces: ['MAT271-01P'],
      seats_left: 8,
    },
  ]),
  row('INF351-02P', 'practice', 'wed', '13:30', '15:20', 'B-204', 'M. Aibek', 11, [
    {
      for_section: 'INF351-02P',
      section_ids: ['INF351-03P'],
      replaces: ['INF351-02P'],
      seats_left: 14,
    },
  ]),
  row('INF361-01N', 'lecture', 'mon', '13:30', '15:20', 'C-305', 'Prof. K. Dauren', 19, [
    {
      for_section: 'INF361-01N',
      section_ids: ['INF361-02N', 'INF361-03P'],
      replaces: ['INF361-01N', 'INF361-01P'],
      seats_left: 6,
    },
  ]),
  row('INF351-01N', 'lecture', 'mon', '10:30', '12:20', 'C-201', 'Prof. S. Aigerim', 27),
  row('MAT271-01N', 'lecture', 'tue', '10:30', '12:20', 'A-105', 'Prof. T. Bolat', 29, [
    {
      for_section: 'MAT271-01N',
      section_ids: ['MAT271-02N'],
      replaces: ['MAT271-01N'],
      seats_left: 3,
    },
  ]),
  row('INF353-01N', 'lecture', 'wed', '10:30', '11:20', 'C-104', 'R. Yerlan', null, [], true),
]

const FINAL: FinalSnapshot = {
  rows: CHECKLIST_ROWS,
  seats_at: ago(3),
  done: ['MAT271-01P'],
  outdated: false,
}

const FINAL_MEETINGS = [INF351_N, INF351_P, MAT271_N, MAT271_P, INF361_N, INF361_P, INF353_N]

// ---------- the plans ----------

const MIDWAY = view({
  credits: 12,
  courses: [INF351, MAT271],
  slots: [SLOT_OPEN],
  candidates: CANDIDATES,
  preferences: FRI_AND_TEN,
  interests: ['ai_ml'],
  timetable: timetable([INF351_N, INF351_P, MAT271_N, MAT271_P]),
  issues: [
    {
      code: 'slot_unchosen',
      severity: 'warning',
      ref: 'INF3XX',
      message: 'Technical elective is not chosen',
    },
  ],
  next_actions: ['choose_elective:INF3XX', 'decide_retake:INF271', 'show_timetable'],
  can_undo: true,
  last_step: step('assistant', '+INF271', { code: 'add', params: { code: 'INF271' } }),
  version: 3,
})

const OVER_LIMIT_MEETINGS = [
  INF351_N,
  INF351_P,
  MAT271_N,
  MAT271_P,
  INF361_N,
  INF361_P,
  INF271_N,
  INF271_P,
]

const OVER_LIMIT = view({
  credits: 24,
  courses: [INF351, MAT271, INF361(), INF271_RETAKE],
  slots: [SLOT_CHOSEN],
  candidates: CANDIDATES.filter((c) => c.code !== 'INF271'),
  preferences: FRI_AND_TEN,
  interests: ['ai_ml'],
  pins: ['INF361-01P'],
  timetable: timetable(OVER_LIMIT_MEETINGS, { labels: ['best_match', 'fewest_gaps'] }),
  alternatives: [
    alternative(
      'A',
      OVER_LIMIT_MEETINGS.map((m) => (m.section_id === 'INF361-01P' ? INF361_P2 : m)),
      ['starts_latest'],
      2,
      5,
      3,
    ),
    alternative(
      'B',
      [INF351_N2, INF351_P3, MAT271_N, MAT271_P, INF361_N2, INF361_P3, INF271_N, INF271_P],
      ['most_seats', 'free_day:mon'],
      0,
      8,
      5,
    ),
  ],
  issues: [
    {
      code: 'over_credit_limit',
      severity: 'warning',
      ref: null,
      message: '24 credits, guide is 21',
    },
  ],
  stage: 'timetable',
  next_actions: ['show_alternatives', 'finalize'],
  can_undo: true,
  last_step: step('student', 'INF3XX=INF361', CHOOSE_INF361),
  version: 9,
})

const PREVIEW = view({
  term: S6,
  credits: 12,
  courses: [
    course('INF352', 'Software Engineering', 6),
    course('INF356', 'Computer Networks', 6, {
      status: 'provisional',
      reason: 'Open to you if you pass INF355',
      reason_code: 'provisional',
      params: { codes: 'INF355' },
      provisional_for: [INF355],
    }),
    course('INF372', 'Operating Systems Security', 6, {
      status: 'locked',
      reason: "Needs INF271, which you haven't passed yet",
      reason_code: 'missing_prereq',
      params: { codes: 'INF271' },
      missing: [INF271_REF],
    }),
  ],
  slots: [{ ...SLOT_OPEN, code: 'INF4XX', semester: 6 }],
  candidates: [{ ...RETAKE_INF271, check_in_portal: true }],
  issues: [
    {
      code: 'not_eligible',
      severity: 'blocking',
      ref: 'INF372',
      message: "Needs INF271, which you haven't passed yet",
    },
    {
      code: 'slot_unchosen',
      severity: 'warning',
      ref: 'INF4XX',
      message: 'Technical elective is not chosen',
    },
  ],
  version: 1,
})

/** A preview term with nothing wrong but the term: «Готово» is blocked by `preview_term` alone. */
const PREVIEW_BLOCKED = view({
  term: S6,
  credits: 12,
  courses: [course('INF352', 'Software Engineering', 6), course('INF354', 'Compilers', 6)],
  issues: [
    {
      code: 'preview_term',
      severity: 'blocking',
      ref: 's6',
      message:
        'Sections of this semester are not published yet, so there is nothing to register for',
    },
  ],
  version: 2,
})

/** A live term where one course counts on a registered course being passed. */
const PROVISIONAL = view({
  credits: 15,
  courses: [
    INF351,
    course('INF353', 'Information Security', 3, {
      source: 'registered',
      status: 'registered',
      reason: 'You are registered for it in the portal',
      reason_code: 'registered',
    }),
    course('INF357', 'Cloud Security', 6, {
      source: 'added',
      status: 'provisional',
      reason: 'Open to you if you pass INF353',
      reason_code: 'provisional',
      params: { codes: 'INF353' },
      provisional_for: [INF353_REF],
    }),
  ],
  registered: { INF353: ['INF353-01N'] },
  timetable: timetable([INF351_N, INF351_P, INF353_N, INF357_N]),
  next_actions: ['finalize'],
  version: 6,
})

const ADD_DROP = view({
  credits: 15,
  seats_checked_at: ago(18),
  courses: [
    course('INF351', 'Project Management', 6, {
      source: 'registered',
      status: 'registered',
      reason: 'You are registered for it in the portal',
      reason_code: 'registered',
    }),
    course('MAT271', 'Probability and Statistics', 6, {
      source: 'registered',
      status: 'registered',
      reason: 'You are registered for it in the portal',
      reason_code: 'registered',
    }),
    course('INF353', 'Information Security', 3),
  ],
  slots: [SLOT_OPEN],
  candidates: CANDIDATES.filter((c) => c.kind !== 'ahead'),
  excluded: [HUM201],
  // MAT271's section is not known: the pane says clashes with it are not checked.
  registered: { INF351: ['INF351-01N', 'INF351-02P'], MAT271: [] },
  preferences: { ...PREFS, free_days: [{ day: 'fri', hard: false }] },
  timetable: timetable([INF351_N, INF351_P, INF353_N]),
  issues: [
    {
      code: 'slot_unchosen',
      severity: 'warning',
      ref: 'INF3XX',
      message: 'Technical elective is not chosen',
    },
    {
      code: 'registered_section_unknown',
      severity: 'warning',
      ref: 'MAT271',
      message: 'MAT271 section is unknown',
    },
    { code: 'mandatory_excluded', severity: 'info', ref: 'HUM201', message: 'HUM201 was removed' },
  ],
  next_actions: ['choose_elective:INF3XX', 'resolve_issue:MAT271'],
  can_undo: true,
  last_step: step('student', '-HUM201', { code: 'remove', params: { code: 'HUM201' } }),
  version: 14,
})

const UNPLACED = view({
  credits: 24,
  courses: [INF351, MAT271, INF361(), INF271_RETAKE],
  slots: [SLOT_CHOSEN],
  preferences: FRI_AND_TEN,
  timetable: timetable([INF351_N, INF351_P, MAT271_N, MAT271_P]),
  unplaced: [
    { code: 'INF361', reason: 'filtered', filters: ['free_day:fri'], conflicts_with: [] },
    { code: 'INF271', reason: 'conflict', filters: [], conflicts_with: ['MAT271', 'INF351'] },
  ],
  diagnostics: {
    no_choice: [
      { code: 'INF361', reason: 'filtered', filters: ['free_day:fri'], conflicts_with: [] },
    ],
    incompatible_pairs: [['INF271', 'MAT271']],
    relaxations: [
      { kind: 'free_day', ref: 'fri', cost: 1, section_ids: ['INF361-04P'] },
      { kind: 'earliest_start', ref: '10:00', cost: 2, section_ids: ['INF271-03P'] },
      { kind: 'pin', ref: 'INF351-01N', cost: 1, section_ids: ['INF351-02N'] },
    ],
    drops: [
      { code: 'INF361', slot: 'INF3XX' },
      { code: 'INF271', slot: null },
    ],
    search_complete: true,
  },
  issues: [
    { code: 'unplaced', severity: 'warning', ref: 'INF361', message: 'INF361 does not fit' },
    { code: 'unplaced', severity: 'warning', ref: 'INF271', message: 'INF271 does not fit' },
    {
      code: 'over_credit_limit',
      severity: 'warning',
      ref: null,
      message: '24 credits, guide is 21',
    },
  ],
  stage: 'timetable',
  next_actions: ['resolve_issue:INF361'],
  can_undo: true,
  last_step: step('assistant', '+INF271', { code: 'add', params: { code: 'INF271' } }),
  version: 11,
})

const FINALIZED = view({
  credits: 21,
  seats_checked_at: ago(3),
  courses: [INF351, MAT271, INF361(), INF353_REGISTERED],
  slots: [SLOT_CHOSEN],
  preferences: FRI_AND_TEN,
  timetable: timetable(FINAL_MEETINGS),
  registered: { INF353: ['INF353-01N'] },
  stage: 'final',
  final: FINAL,
  next_actions: ['refresh_seats'],
  can_undo: true,
  last_step: step('student', 'INF3XX=INF361', CHOOSE_INF361),
  version: 17,
})

const REPAIR = view({
  ...FINALIZED,
  seats_checked_at: ago(1),
  issues: [
    { code: 'section_full', severity: 'warning', ref: 'INF361-01P', message: 'INF361-01P is full' },
  ],
  repair: {
    id: 'rp-1',
    base_section_ids: [
      'INF351-01N',
      'INF351-02P',
      'MAT271-01N',
      'MAT271-01P',
      'INF361-01N',
      'INF361-01P',
    ],
    section_ids: [
      'INF351-01N',
      'INF351-03P',
      'MAT271-01N',
      'MAT271-01P',
      'INF361-01N',
      'INF361-02P',
    ],
    replaced: { 'INF361-01P': ['INF361-02P'], 'INF351-02P': ['INF351-03P'] },
    reasons: { 'INF361-01P': 'full' },
    unresolved: [],
    kinds: { 'INF361-01P': 'practice', 'INF351-02P': 'practice' },
  },
  final: {
    ...FINAL,
    seats_at: ago(1),
    rows: CHECKLIST_ROWS.map((r) => (r.section_id === 'INF361-01P' ? { ...r, seats_left: 0 } : r)),
  },
  version: 18,
})

/** MAT271-01P vanished from the SDU data: its row heads the checklist, and a replacement is proposed. */
const VANISHED = view({
  ...FINALIZED,
  seats_checked_at: ago(1),
  issues: [
    {
      code: 'section_gone',
      severity: 'warning',
      ref: 'MAT271-01P',
      message: 'MAT271-01P is no longer in the SDU data',
    },
  ],
  repair: {
    id: 'rp-2',
    base_section_ids: [
      'INF351-01N',
      'INF351-02P',
      'MAT271-01N',
      'MAT271-01P',
      'INF361-01N',
      'INF361-01P',
    ],
    section_ids: [
      'INF351-01N',
      'INF351-02P',
      'MAT271-01N',
      'MAT271-02P',
      'INF361-01N',
      'INF361-01P',
    ],
    replaced: { 'MAT271-01P': ['MAT271-02P'] },
    reasons: { 'MAT271-01P': 'gone' },
    unresolved: [],
    kinds: { 'MAT271-01P': 'practice' },
  },
  final: {
    ...FINAL,
    seats_at: ago(1),
    done: [],
    rows: [
      ...CHECKLIST_ROWS.filter((r) => r.section_id === 'MAT271-01P').map((r) => ({
        ...r,
        gone: true,
        seats_left: null,
      })),
      ...CHECKLIST_ROWS.filter((r) => r.section_id !== 'MAT271-01P'),
    ],
  },
  version: 19,
})

const DEMO = view({
  ...MIDWAY,
  term: { ...S5, source: 'demo' },
  seats_checked_at: null,
})

// ---------- sections and facts by course, for the picker, «закрепить» and prerequisite links ----------

const section = (
  id: string,
  kind: SectionKind,
  weekday: Weekday,
  start: string,
  end: string,
  room: string,
  instructor: string,
  seats_left: number,
): Section => ({
  id,
  course_code: id.split('-')[0] ?? '',
  kind,
  number: id.split('-')[1] ?? '',
  instructor,
  capacity: 30,
  enrolled: 30 - seats_left,
  seats_left,
  slots: [{ weekday, start, end, room }],
})

const bundle = (sections: Section[], over: Partial<SectionBundle> = {}): SectionBundle => ({
  section_ids: sections.map((s) => s.id),
  sections,
  seats_left: Math.min(...sections.map((s) => s.seats_left)),
  current: false,
  fits: true,
  pinned: false,
  ...over,
})

const sectionsOfCourse = (
  code: string,
  title: string,
  bundles: SectionBundle[],
  over: Partial<CourseSections> = {},
): CourseSections => ({
  code,
  title,
  links_known: true,
  bundles,
  registered: [],
  pins: [],
  ...over,
})

const S351_N1 = section(
  'INF351-01N',
  'lecture',
  'mon',
  '10:30',
  '12:20',
  'C-201',
  'Prof. S. Aigerim',
  27,
)
const S351_N2 = section(
  'INF351-02N',
  'lecture',
  'tue',
  '15:30',
  '17:20',
  'C-202',
  'Prof. K. Dana',
  12,
)
const S351_P2 = section('INF351-02P', 'practice', 'wed', '13:30', '15:20', 'B-204', 'R. Yerlan', 9)
const S351_P3 = section('INF351-03P', 'practice', 'thu', '15:30', '17:20', 'B-110', 'R. Yerlan', 4)
const S361_N1 = section(
  'INF361-01N',
  'lecture',
  'mon',
  '13:30',
  '15:20',
  'C-305',
  'Prof. A. Timur',
  14,
)
const S361_P1 = section('INF361-01P', 'practice', 'tue', '13:30', '15:20', 'C-107', 'M. Aidar', 2)
const S361_P2 = section('INF361-02P', 'practice', 'thu', '15:30', '17:20', 'C-110', 'M. Aidar', 11)
const S361_P3 = section('INF361-03P', 'practice', 'fri', '10:30', '12:20', 'C-109', 'N. Aruzhan', 0)
const S271_N1 = section(
  'MAT271-01N',
  'lecture',
  'tue',
  '10:30',
  '12:20',
  'A-105',
  'Prof. T. Bolat',
  29,
)
const S271_P1 = section('MAT271-01P', 'practice', 'thu', '13:30', '15:20', 'A-108', 'B. Samal', 18)
const S271_P2 = section('MAT271-02P', 'practice', 'fri', '13:30', '15:20', 'A-108', 'B. Samal', 7)

/** By course code. Pins and the registered sections are the plan's own, so a fixture can answer for its view. */
export const COURSE_SECTIONS: Record<'INF351' | 'MAT271' | 'INF361', CourseSections> = {
  INF351: sectionsOfCourse(
    'INF351',
    'Project Management',
    [
      bundle([S351_N1, S351_P2], { current: true }),
      bundle([S351_N1, S351_P3]),
      bundle([S351_N2, S351_P2], { fits: false }),
      bundle([S351_N2, S351_P3], { fits: false }),
    ],
    { registered: ['INF351-01N', 'INF351-02P'] },
  ),
  MAT271: sectionsOfCourse('MAT271', 'Probability and Statistics', [
    bundle([S271_N1, S271_P1], { current: true }),
    bundle([S271_N1, S271_P2]),
  ]),
  INF361: sectionsOfCourse(
    'INF361',
    'Machine Learning',
    [
      bundle([S361_N1, S361_P1], { current: true }),
      bundle([S361_N1, S361_P2]),
      bundle([S361_N1, S361_P3], { fits: false }),
    ],
    { links_known: false },
  ),
}

const courseFacts = (
  over: Partial<CourseFacts> & Pick<CourseFacts, 'code' | 'title'>,
): CourseFacts => ({
  credits: 6,
  ects: 6,
  kind: 'mandatory',
  department: 'Computer Science',
  semester: 4,
  requisites_text: null,
  prerequisites_known: true,
  requires: [],
  corequires: [],
  unlocks: [],
  in_plan: false,
  source: null,
  eligible: true,
  reason: 'Open to you',
  reason_code: 'open',
  params: {},
  missing: [],
  provisional_for: [],
  sections: null,
  ...over,
})

export const COURSE_FACTS: Record<'INF271' | 'INF355' | 'INF353', CourseFacts> = {
  INF271: courseFacts({
    code: 'INF271',
    title: 'Operating Systems',
    unlocks: [
      { code: 'INF372', title: 'Operating Systems Security' },
      { code: 'INF356', title: 'Computer Networks' },
    ],
    reason: 'Failed earlier; you can take it again',
    reason_code: 'retake_failed',
  }),
  INF355: courseFacts({
    code: 'INF355',
    title: 'Computer Architecture',
    semester: 5,
    requires: [{ code: 'INF251', title: 'Digital Logic' }],
    unlocks: [{ code: 'INF356', title: 'Computer Networks' }],
    eligible: false,
    reason: "Needs INF251, which you haven't passed yet",
    reason_code: 'missing_prereq',
    params: { codes: 'INF251' },
    missing: [{ code: 'INF251', title: 'Digital Logic' }],
  }),
  INF353: courseFacts({
    code: 'INF353',
    title: 'Information Security',
    credits: 3,
    ects: 4,
    semester: 5,
    in_plan: true,
    source: 'registered',
    unlocks: [{ code: 'INF357', title: 'Cloud Security' }],
    reason: 'You are registered for it in the portal',
    reason_code: 'registered',
  }),
}

export const SEAT_CHANGES: SeatChange[] = [
  { section_id: 'INF361-01P', seats_before: 2, seats_after: 0 },
  { section_id: 'INF351-03P', seats_before: 6, seats_after: 4 },
]

// ---------- the catalogue the preview page switches between ----------

export interface PlanFixture {
  id: string
  label: string
  status?: PlanPaneStatus
  view: PlanView | null
  terms: TermList
  /** What the last operation answered, for the notices above the plan. */
  results?: OpResult[]
}

const REJECTED_ADD: OpResult = {
  op: 'add',
  ref: 'INF372',
  status: 'rejected',
  reason: 'not_eligible',
  params: { missing: 'INF271' },
  message: "Needs INF271, which you haven't passed yet",
  confirm_id: null,
}

const MAT271_P2 = meeting('MAT271-02P', 'practice', 'fri', '13:30', '15:20', 'A-108')
const PIN_AFTER = [INF351_N, INF351_P3, MAT271_N, MAT271_P2]

/** What the server answers when asked to preview pinning INF351-03P on the midway plan: nothing is saved. */
export const PIN_PREVIEW: PlanOpsResult = {
  view: {
    ...MIDWAY,
    pins: ['INF351-03P'],
    timetable: timetable(PIN_AFTER, { metrics: metricsOf(PIN_AFTER, 0) }),
  },
  results: [
    {
      op: 'pin',
      ref: 'INF351-03P',
      status: 'applied',
      reason: null,
      params: {},
      message: '',
      confirm_id: null,
    },
  ],
  diff: {
    courses_added: [],
    courses_removed: [],
    sections_added: ['INF351-03P', 'MAT271-02P'],
    sections_removed: ['INF351-02P', 'MAT271-01P'],
    credits_before: MIDWAY.credits,
    credits_after: MIDWAY.credits,
  },
}

export const FIXTURES: PlanFixture[] = [
  { id: 'midway', label: 'Live, slot not chosen', view: MIDWAY, terms: TERMS },
  {
    id: 'over-limit',
    label: 'Over the credit guide, alternatives',
    view: OVER_LIMIT,
    terms: TERMS,
  },
  {
    id: 'preview',
    label: 'Preview term, locked and provisional',
    view: PREVIEW,
    terms: { ...TERMS, default_term_id: 's6' },
    results: [REJECTED_ADD],
  },
  {
    id: 'preview-blocked',
    label: 'Preview term, «Готово» blocked',
    view: PREVIEW_BLOCKED,
    terms: { ...TERMS, default_term_id: 's6' },
  },
  { id: 'provisional', label: 'Provisional course, live term', view: PROVISIONAL, terms: TERMS },
  { id: 'add-drop', label: 'Registered courses, unknown section', view: ADD_DROP, terms: TERMS },
  { id: 'unplaced', label: 'Unplaced + diagnostics', view: UNPLACED, terms: TERMS },
  { id: 'repair', label: 'Repair proposal pending', view: REPAIR, terms: TERMS },
  { id: 'vanished', label: 'Vanished section in the checklist', view: VANISHED, terms: TERMS },
  { id: 'finalized', label: 'Finalized, checklist', view: FINALIZED, terms: TERMS },
  { id: 'demo', label: 'Demo data', view: DEMO, terms: DEMO_TERMS },
  { id: 'loading', label: 'Loading', status: 'loading', view: null, terms: TERMS },
  { id: 'empty', label: 'Empty plan', view: view({ credits: 0, term: S7 }), terms: TERMS },
  { id: 'error', label: 'Error', status: 'error', view: null, terms: TERMS },
]

export function fixture(id: string): PlanFixture {
  const found = FIXTURES.find((f) => f.id === id)
  if (!found) throw new Error(`No plan fixture "${id}"`)
  return found
}

/** The view of a fixture that has one (every fixture but the error state). */
export function fixtureView(id: string): PlanView {
  const found = fixture(id).view
  if (!found) throw new Error(`Plan fixture "${id}" has no view`)
  return found
}
