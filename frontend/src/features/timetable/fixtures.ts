import type { Course, Meeting, Section, Variant } from '@/api/types'

const section = (
  id: string,
  course_code: string,
  kind: Section['kind'],
  seats_left: number,
): Section => ({
  id,
  course_code,
  kind,
  number: id.split('-')[1] ?? '',
  instructor: 'Staff',
  capacity: 30,
  enrolled: 30 - seats_left,
  seats_left,
  slots: [],
})

const meeting = (
  section_id: string,
  kind: Meeting['kind'],
  weekday: Meeting['weekday'],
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

export const COURSES: Course[] = [
  {
    code: 'INF351',
    title: 'Project Management',
    credits: 5,
    kind: 'mandatory',
    department: 'INF',
    requires: [],
    corequires: [],
    prerequisites_known: true,
    sections: [
      section('INF351-01N', 'INF351', 'lecture', 19),
      section('INF351-02P', 'INF351', 'practice', 11),
    ],
  },
  {
    code: 'MAT271',
    title: 'Probability',
    credits: 5,
    kind: 'mandatory',
    department: 'MAT',
    requires: [],
    corequires: [],
    prerequisites_known: true,
    sections: [
      section('MAT271-01N', 'MAT271', 'lecture', 29),
      section('MAT271-01P', 'MAT271', 'practice', 1),
    ],
  },
  {
    code: 'INF271',
    title: 'Operating Systems',
    credits: 5,
    kind: 'mandatory',
    department: 'INF',
    requires: [],
    corequires: [],
    prerequisites_known: true,
    sections: [section('INF271-01N', 'INF271', 'lecture', 48)],
  },
  {
    code: 'INF372',
    title: 'Machine Learning',
    credits: 5,
    kind: 'elective',
    department: 'INF',
    requires: [],
    corequires: [],
    prerequisites_known: true,
    sections: [section('INF372-01L', 'INF372', 'lab', 11)],
  },
]

/** A: no early start on Monday or Tuesday, and INF271 overlaps MAT271 practice on Wednesday. */
export const VARIANT_A: Variant = {
  id: 'A',
  section_ids: ['INF351-01N', 'INF351-02P', 'MAT271-01P', 'INF271-01N', 'INF372-01L'],
  meetings: [
    meeting('INF351-01N', 'lecture', 'thu', '08:30', '10:20', 'C-201'),
    meeting('INF351-02P', 'practice', 'thu', '13:30', '15:20', 'B-204'),
    meeting('MAT271-01N', 'lecture', 'tue', '10:30', '12:20', 'A-105'),
    meeting('MAT271-01P', 'practice', 'wed', '13:30', '15:20', 'A-108'),
    meeting('INF271-01N', 'lecture', 'wed', '13:30', '15:20', 'C-201'),
    meeting('INF372-01L', 'lab', 'fri', '13:30', '15:20', 'C-107'),
  ],
  metrics: {
    early_days: 3,
    free_day_classes: 1,
    gaps: 2,
    tightest_section: 'MAT271-01P',
    tightest_seats: 1,
  },
  conflicts: [{ a: 'MAT271-01P', b: 'INF271-01N', weekday: 'wed', start: '13:30', end: '15:20' }],
}

/** B: clean, the fewest early starts. */
export const VARIANT_B: Variant = {
  id: 'B',
  section_ids: ['INF351-01N', 'INF351-02P', 'MAT271-01P', 'INF372-01L'],
  meetings: [
    meeting('INF351-01N', 'lecture', 'mon', '13:30', '15:20', 'C-201'),
    meeting('INF351-02P', 'practice', 'thu', '13:30', '15:20', 'B-204'),
    meeting('MAT271-01N', 'lecture', 'tue', '13:30', '15:20', 'A-105'),
    meeting('MAT271-01P', 'practice', 'wed', '10:30', '12:20', 'A-108'),
    meeting('INF372-01L', 'lab', 'fri', '13:30', '15:20', 'C-107'),
  ],
  metrics: {
    early_days: 1,
    free_day_classes: 0,
    gaps: 0,
    tightest_section: 'MAT271-01P',
    tightest_seats: 1,
  },
  conflicts: [],
}

export const VARIANTS: Variant[] = [VARIANT_A, VARIANT_B]
export const PLAN = ['INF351', 'MAT271', 'INF271', 'INF372']
