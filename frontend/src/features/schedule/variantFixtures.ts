import type {
  BuildTimetableResponse,
  PreferenceScoreRead,
  SectionRead,
  TimetableRead,
} from '@/api/generated'

export const SECTION_A: SectionRead = {
  id: 'INF271-01N',
  course_code: 'INF271',
  kind: 'N',
  number: '01',
  instructor: 'Test Teacher A',
  free_seats: 5,
  capacity: 20,
  enrolled: 15,
  slots: [{ weekday: 'monday', start: '09:15:00', end: '10:35:00', room: 'C-201' }],
}
export const SECTION_B: SectionRead = {
  ...SECTION_A,
  id: 'INF271-02N',
  number: '02',
  instructor: 'Test Teacher B',
  slots: [{ weekday: 'tuesday', start: '14:10:00', end: '15:00:00', room: 'D-100' }],
}

export function score(
  signal: string,
  satisfied: boolean,
  weight: number,
  detail = `detail of ${signal}`,
): PreferenceScoreRead {
  return { signal, satisfied, weight, contribution: satisfied ? weight : 0, detail }
}

export function variant(sections: SectionRead[], scores: PreferenceScoreRead[]): TimetableRead {
  return {
    sections,
    scores,
    score: scores.reduce((sum, item) => sum + item.contribution, 0),
  }
}

/** Variant 1 meets 2 of 3 stated preferences (7 of 9.5 points); variant 2 meets 1 (3 points). */
export const VARIANT_1 = variant(
  [SECTION_A],
  [
    score('earliest_start', true, 3),
    score('free_friday', true, 4),
    score('preferred_instructor', false, 1.5),
    score('compactness', false, 1),
  ],
)
export const VARIANT_2 = variant(
  [SECTION_B],
  [
    score('earliest_start', true, 3),
    score('free_friday', false, 4),
    score('preferred_instructor', false, 1.5),
    score('compactness', false, 1),
  ],
)

export const RANKED: BuildTimetableResponse = {
  found: true,
  combinations_examined: 2,
  timetables: [VARIANT_1, VARIANT_2],
}
