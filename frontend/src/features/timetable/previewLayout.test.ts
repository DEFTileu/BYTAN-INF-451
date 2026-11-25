import { describe, expect, it } from 'vitest'

import type { Meeting } from '@/api/types'

import { placePreview } from './previewLayout'

const at = (
  section_id: string,
  weekday: Meeting['weekday'],
  start: string,
  end: string,
  kind: Meeting['kind'] = 'practice',
): Meeting => ({
  section_id,
  course_code: section_id.split('-')[0] ?? '',
  kind,
  weekday,
  start,
  end,
  room: 'A-1',
})

const LECTURE = at('INF351-01N', 'mon', '10:30', '12:20', 'lecture')
const OLD_PRACTICE = at('INF351-02P', 'wed', '13:30', '15:20')
const NEW_PRACTICE = at('INF351-03P', 'thu', '15:30', '17:20')
const STATS = at('MAT271-01P', 'thu', '13:30', '15:20')
const STATS_MOVED = at('MAT271-02P', 'fri', '13:30', '15:20')

const marks = (placed: ReturnType<typeof placePreview>) =>
  Object.fromEntries(placed.map((p) => [p.meeting.section_id, p.mark ?? null]))

describe('placePreview', () => {
  it('draws the pinned section as a ghost, a section that has to move as moved, and what leaves as gone', () => {
    const placed = placePreview(
      [LECTURE, OLD_PRACTICE, STATS],
      [LECTURE, NEW_PRACTICE, STATS_MOVED],
      'INF351-03P',
    )
    expect(marks(placed)).toEqual({
      'INF351-01N': null,
      'INF351-02P': 'gone',
      'INF351-03P': 'ghost',
      'MAT271-01P': 'gone',
      'MAT271-02P': 'moved',
    })
  })

  it('keeps a section that stays where it is unmarked, once', () => {
    const placed = placePreview([LECTURE, OLD_PRACTICE], [LECTURE, NEW_PRACTICE], 'INF351-03P')
    expect(placed.filter((p) => p.meeting.section_id === 'INF351-01N')).toHaveLength(1)
    expect(placed.find((p) => p.meeting.section_id === 'INF351-01N')?.mark).toBeUndefined()
  })

  it('keeps preview blocks in different slots at their normal width', () => {
    const placed = placePreview([OLD_PRACTICE], [NEW_PRACTICE], 'INF351-03P')
    expect(placed.map((p) => p.mark)).toEqual(['gone', 'ghost'])
    expect(placed.every((p) => p.previewLane === undefined)).toBe(true)
  })

  it('marks nothing as a ghost when the section is already in the timetable', () => {
    const placed = placePreview([LECTURE, OLD_PRACTICE], [LECTURE, OLD_PRACTICE], 'INF351-02P')
    expect(placed.every((p) => p.mark === undefined)).toBe(true)
  })

  it('leaves a Saturday meeting out, like the grid does', () => {
    const saturday = at('INF361-01P', 'sat', '10:30', '12:20')
    expect(placePreview([LECTURE], [LECTURE, saturday], 'INF361-01P')).toHaveLength(1)
  })
})
