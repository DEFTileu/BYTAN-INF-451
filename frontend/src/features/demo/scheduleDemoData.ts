import type {
  AssistantDraftRead,
  BuildTimetableResponse,
  SectionRead,
  TimeSlotRead,
} from '@/api/generated'

export const scenarios = {
  empty: 'Empty timetable',
  selected: 'Selected sections',
  alternatives: 'Timetable alternatives',
  conflict: 'Timetable conflict',
  incomplete: 'Missing meeting data',
  unavailable: 'Unavailable and full sections',
  'no-results': 'No timetable found',
  'limited-search': 'Limited search',
  loading: 'Loading',
  saving: 'Loading context',
  error: 'Load error',
  stale: 'Context error',
} as const
export type Scenario = keyof typeof scenarios
const firstSlot: TimeSlotRead = {
  weekday: 'monday',
  start: '09:30:00',
  end: '10:20:00',
  room: 'Demo room',
}
const overlapSlot: TimeSlotRead = { weekday: 'monday', start: '10:00:00', end: '11:50:00' }
export const sampleSections: [SectionRead, SectionRead] = [
  {
    id: 'INF271-01N',
    course_code: 'INF271',
    kind: 'N',
    number: '01',
    instructor: 'Demo instructor',
    capacity: 30,
    enrolled: 20,
    free_seats: 10,
    slots: [firstSlot],
  },
  {
    id: 'INF271-01P',
    course_code: 'INF271',
    kind: 'P',
    number: '01',
    capacity: 25,
    enrolled: 20,
    free_seats: 5,
    slots: [{ weekday: 'thursday', start: '11:30:00', end: '12:20:00' }],
  },
]
export function demoDraft(scenario: Scenario): AssistantDraftRead {
  const sections =
    scenario === 'empty' || scenario === 'loading' ? [] : structuredClone(sampleSections)
  if (scenario === 'conflict' && sections[1])
    sections[1].slots = [{ weekday: 'monday', start: '10:00:00', end: '11:50:00' }]
  if (scenario === 'incomplete' && sections[1]) sections[1].slots = []
  if (scenario === 'unavailable' && sections[0]) {
    sections[0].enrolled = sections[0].capacity
    sections[0].free_seats = 0
  }
  return {
    id: 'demo-draft',
    title: 'Synthetic semester plan',
    data_source: 'fixture',
    revision: 1,
    note: '',
    updated_at: '2026-10-10T12:00:00Z',
    preferences: {},
    course_codes: sections.length ? ['INF271'] : [],
    sections,
    section_ids: [
      ...sections.map((s) => s.id),
      ...(scenario === 'unavailable' ? ['INF271-removed'] : []),
    ],
    missing_section_ids: scenario === 'unavailable' ? ['INF271-removed'] : [],
    validation: {
      valid: scenario === 'selected',
      complete: scenario === 'selected',
      prerequisites_known: false,
      section_combination_known: false,
      conflicts:
        scenario === 'conflict'
          ? [
              {
                first_section_id: sampleSections[0].id,
                second_section_id: sampleSections[1].id,
                first_slot: firstSlot,
                second_slot: overlapSlot,
                description: 'Synthetic overlap: Monday 10:00–10:50.',
              },
            ]
          : [],
      missing_schedule_section_ids: scenario === 'incomplete' ? ['INF271-01P'] : [],
      full_section_ids: scenario === 'unavailable' ? ['INF271-01N'] : [],
    },
  }
}
export function demoAlternatives(scenario: Scenario): BuildTimetableResponse | undefined {
  if (!['alternatives', 'no-results', 'limited-search'].includes(scenario)) return undefined
  return {
    found: scenario !== 'no-results',
    combinations_examined: 2,
    search_complete: scenario !== 'limited-search',
    section_combinations_verified: false,
    timetables:
      scenario === 'no-results'
        ? []
        : [
            { sections: structuredClone(sampleSections), score: 1, scores: [] },
            {
              sections: [
                {
                  ...sampleSections[0],
                  id: 'INF271-02N',
                  slots: [{ weekday: 'tuesday', start: '14:30:00', end: '15:20:00' }],
                },
                sampleSections[1],
              ],
              score: 0.8,
              scores: [],
            },
          ],
  }
}
