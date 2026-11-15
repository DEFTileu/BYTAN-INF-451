import type {
  Backup,
  ChecklistRow,
  ElectiveFacts,
  ElectiveOptionsView,
  FinalSnapshot,
  Meeting,
  PlanCandidate,
  PlanPreferences,
  PlanSlot,
  SectionKind,
  Term,
  TermList,
  Timetable,
  Weekday,
} from '@/api/types'

import type { PlanCourseX, PlanPaneStatus, PlanViewX } from './types'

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

const INF351_N = meeting('INF351-01N', 'lecture', 'mon', '10:30', '12:20', 'C-201')
const INF351_P = meeting('INF351-02P', 'practice', 'wed', '13:30', '15:20', 'B-204')
const MAT271_N = meeting('MAT271-01N', 'lecture', 'tue', '10:30', '12:20', 'A-105')
const MAT271_P = meeting('MAT271-01P', 'practice', 'thu', '13:30', '15:20', 'A-108')
const INF361_N = meeting('INF361-01N', 'lecture', 'mon', '13:30', '15:20', 'C-305')
const INF361_P = meeting('INF361-01P', 'practice', 'tue', '13:30', '15:20', 'C-107')
const INF271_N = meeting('INF271-01N', 'lecture', 'wed', '10:30', '12:20', 'C-201')
const INF271_P = meeting('INF271-02P', 'practice', 'thu', '10:30', '12:20', 'B-204')
const INF353_N = meeting('INF353-01N', 'lecture', 'wed', '10:30', '11:20', 'C-104')

function timetable(meetings: Meeting[], over: Partial<Timetable> = {}): Timetable {
  return {
    id: 'current',
    section_ids: [...new Set(meetings.map((m) => m.section_id))],
    meetings,
    penalty: 0,
    breakdown: [],
    metrics: {
      gaps: 1,
      days: [...new Set(meetings.map((m) => m.weekday))],
      earliest_start: '10:30',
      latest_end: '15:20',
      min_seats: 5,
    },
    labels: ['best_match'],
    full_sections: [],
    ...over,
  }
}

const course = (
  code: string,
  title: string,
  credits: number,
  over: Partial<PlanCourseX> = {},
): PlanCourseX => ({
  code,
  title,
  credits,
  source: 'mandatory',
  status: 'available',
  reason: 'Open to you',
  slot: null,
  ...over,
})

const INF351 = course('INF351', 'Project Management', 6)
const MAT271 = course('MAT271', 'Probability and Statistics', 6)
const INF361 = (over: Partial<PlanCourseX> = {}) =>
  course('INF361', 'Machine Learning', 6, { source: 'slot', slot: 'INF3XX', ...over })
const INF271_RETAKE = course('INF271', 'Operating Systems', 6, {
  source: 'retake',
  status: 'retake',
  reason: 'Retake: you can register again',
})
const INF353_REGISTERED = course('INF353', 'Information Security', 3, {
  source: 'registered',
  status: 'registered',
  reason: 'You are taking it this semester',
})

const SLOT_OPEN: PlanSlot = {
  code: 'INF3XX',
  group: 'Technical elective',
  credits: 6,
  choice: null,
  choice_from: null,
  skipped: false,
}
const SLOT_CHOSEN: PlanSlot = { ...SLOT_OPEN, choice: 'INF361', choice_from: 'plan' }

const CANDIDATES: PlanCandidate[] = [
  {
    code: 'INF271',
    title: 'Operating Systems',
    credits: 6,
    kind: 'retake',
    semester: 4,
    check_in_portal: false,
  },
  {
    code: 'HUM101',
    title: 'History of Kazakhstan',
    credits: 3,
    kind: 'debt',
    semester: 2,
    check_in_portal: true,
  },
  {
    code: 'INF481',
    title: 'Distributed Systems',
    credits: 6,
    kind: 'ahead',
    semester: 7,
    check_in_portal: true,
  },
]

function view(over: Partial<PlanViewX>): PlanViewX {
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
    preferences: PREFS,
    interests: [],
    timetable: null,
    unplaced: [],
    search_complete: true,
    alternatives: [],
    issues: [],
    stage: 'courses',
    next_actions: [],
    repair: null,
    final: null,
    version: 1,
    pins: [],
    diagnostics: null,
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
        { name: 'interest', weight: 2, detail: 'ML' },
        { name: 'fits_unchanged', weight: 3, detail: '' },
        { name: 'unlocks', weight: 1, detail: 'INF462' },
        { name: 'seats_open', weight: 1, detail: '' },
      ],
      score: 7,
    }),
    facts({
      code: 'INF362',
      title: 'Web Development',
      language: 'Russian',
      seats_left: 22,
      signals: [
        { name: 'fits_unchanged', weight: 3, detail: '' },
        { name: 'seats_open', weight: 1, detail: '' },
      ],
      score: 4,
    }),
    facts({
      code: 'INF364',
      title: 'Computer Security',
      eligible: null,
      reason: "BYTAN can't confirm the prerequisites for this course",
      seats_left: 2,
      fits: false,
      fits_unchanged: false,
      signals: [{ name: 'low_seats', weight: -1, detail: '' }],
      score: -1,
    }),
  ],
  unavailable: [
    facts({
      code: 'INF365',
      title: 'Computer Graphics',
      eligible: false,
      reason: "Needs MAT281, which you haven't passed yet",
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
): ChecklistRow => ({
  section_id,
  course_code: section_id.split('-')[0] ?? '',
  kind,
  slots: [{ weekday, start, end, room }],
  instructor,
  seats_left,
  registered,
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
  version: 3,
})

const OVER_LIMIT = view({
  credits: 24,
  courses: [INF351, MAT271, INF361(), INF271_RETAKE],
  slots: [SLOT_CHOSEN],
  candidates: CANDIDATES.filter((c) => c.code !== 'INF271'),
  preferences: FRI_AND_TEN,
  interests: ['ai_ml'],
  pins: ['INF361-01P'],
  timetable: timetable(
    [INF351_N, INF351_P, MAT271_N, MAT271_P, INF361_N, INF361_P, INF271_N, INF271_P],
    {
      labels: ['best_match', 'fewest_gaps'],
    },
  ),
  alternatives: [
    {
      id: 'A',
      section_ids: [
        'INF351-01N',
        'INF351-02P',
        'MAT271-01N',
        'MAT271-01P',
        'INF361-01N',
        'INF361-02P',
        'INF271-01N',
        'INF271-02P',
      ],
      labels: ['starts_latest'],
    },
    {
      id: 'B',
      section_ids: [
        'INF351-01N',
        'INF351-03P',
        'MAT271-01N',
        'MAT271-01P',
        'INF361-02N',
        'INF361-03P',
        'INF271-01N',
        'INF271-02P',
      ],
      labels: ['most_seats', 'free_day:mon'],
    },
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
  version: 9,
})

const PREVIEW = view({
  term: S6,
  credits: 12,
  courses: [
    course('INF352', 'Software Engineering', 6),
    course('INF356', 'Computer Networks', 6, {
      status: 'provisional',
      reason: 'Counts INF355 as passed while it is in progress',
      provisional_for: [{ code: 'INF355', title: 'Database Systems' }],
    }),
    course('INF372', 'Operating Systems Security', 6, {
      status: 'locked',
      reason: "Needs INF271, which you haven't passed yet",
      missing: [{ code: 'INF271', title: 'Operating Systems' }],
    }),
  ],
  slots: [{ ...SLOT_OPEN, code: 'INF4XX' }],
  candidates: [
    {
      code: 'INF271',
      title: 'Operating Systems',
      credits: 6,
      kind: 'retake',
      semester: 4,
      check_in_portal: true,
    },
  ],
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

const ADD_DROP = view({
  credits: 15,
  seats_checked_at: ago(18),
  courses: [
    course('INF351', 'Project Management', 6, {
      source: 'registered',
      status: 'registered',
      reason: 'You are taking it this semester',
    }),
    course('MAT271', 'Probability and Statistics', 6, {
      source: 'registered',
      status: 'registered',
      reason: 'You are taking it this semester',
    }),
    course('INF353', 'Information Security', 3),
  ],
  slots: [SLOT_OPEN],
  candidates: CANDIDATES.filter((c) => c.kind !== 'ahead'),
  excluded: ['HUM201'],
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
  version: 11,
})

const FINALIZED = view({
  credits: 21,
  seats_checked_at: ago(3),
  courses: [INF351, MAT271, INF361(), INF353_REGISTERED],
  slots: [SLOT_CHOSEN],
  preferences: FRI_AND_TEN,
  timetable: timetable(FINAL_MEETINGS),
  stage: 'final',
  final: FINAL,
  next_actions: ['refresh_seats'],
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

const DEMO = view({
  ...MIDWAY,
  term: { ...S5, source: 'demo' },
  seats_checked_at: null,
})

// ---------- the catalogue the preview page switches between ----------

export interface PlanFixture {
  id: string
  label: string
  status?: PlanPaneStatus
  view: PlanViewX | null
  terms: TermList
  undoLabel?: string | null
}

export const FIXTURES: PlanFixture[] = [
  {
    id: 'midway',
    label: 'Live, slot not chosen',
    view: MIDWAY,
    terms: TERMS,
    undoLabel: 'ассистент: +INF271',
  },
  {
    id: 'over-limit',
    label: 'Over the credit guide',
    view: OVER_LIMIT,
    terms: TERMS,
    undoLabel: 'вы: INF361 в слот',
  },
  {
    id: 'preview',
    label: 'Preview term',
    view: PREVIEW,
    terms: { ...TERMS, default_term_id: 's6' },
  },
  {
    id: 'add-drop',
    label: 'Add/drop, registered courses',
    view: ADD_DROP,
    terms: TERMS,
    undoLabel: 'вы: убрал HUM201',
  },
  {
    id: 'unplaced',
    label: 'Unplaced + diagnostics',
    view: UNPLACED,
    terms: TERMS,
    undoLabel: 'ассистент: +INF271',
  },
  { id: 'repair', label: 'Repair proposal pending', view: REPAIR, terms: TERMS },
  {
    id: 'finalized',
    label: 'Finalized, checklist',
    view: FINALIZED,
    terms: TERMS,
    undoLabel: 'вы: «Готово»',
  },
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
