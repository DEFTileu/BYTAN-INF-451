import { describe, expect, it } from 'vitest'

import type { Meeting, PlanCourse } from '@/api/types'
import { gridText } from '@/features/timetable/gridText'

import { STRINGS } from '../strings'
import { buildTimetableSvg, type TimetableImageInput } from './timetableImage'

const m = (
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

const course = (code: string, title: string, credits: number) =>
  ({ code, title, credits }) as PlanCourse

const input = (over: Partial<TimetableImageInput> = {}): TimetableImageInput => ({
  format: 'phone',
  meetings: [
    m('INF351-02N', 'lecture', 'mon', '10:30', '12:20', 'C-201'),
    m('INF351-02P', 'practice', 'wed', '13:30', '14:20', 'B-204'),
  ],
  sectionIds: ['INF351-02N', 'INF351-02P'],
  courses: [course('INF351', 'Software Engineering', 5)],
  unplaced: [],
  freeDays: ['fri'],
  text: {
    ...STRINGS.en.export.image,
    summary: '5 credits · 1 course · gaps: 0',
    term: 'Fall 2027 · semester 5',
    date: '26 Nov 2026',
    kindShort: STRINGS.en.grid.kindShort,
    day: gridText('en').day,
  },
  ...over,
})

describe('buildTimetableSvg', () => {
  it('sizes the canvas for each format', () => {
    expect(buildTimetableSvg(input())).toMatchObject({ width: 1080, height: 1350 })
    expect(buildTimetableSvg(input({ format: 'wide' }))).toMatchObject({ width: 1600, height: 900 })
  })

  it('prints period start and end, weekdays and marks a free day', () => {
    const { svg } = buildTimetableSvg(input())
    for (const s of ['08:30', '09:20', '17:20', 'Mon', 'Fri · free'])
      expect(svg).toContain(`>${s}<`)
    expect(svg).not.toContain('>Sat<')
  })

  it('draws a block that spans periods once, with section and room', () => {
    const { svg } = buildTimetableSvg(input())
    expect(svg.match(/INF351 <tspan/g)).toHaveLength(2)
    expect(svg).toContain('>02N</tspan>')
    expect(svg).toContain('>Lec · C-201<')
    expect(svg).toContain('>Pr · B-204<')
    const height = (id: string) =>
      Number(new RegExp(`<clipPath id="${id}"><rect[^>]* height="([\\d.]+)"`).exec(svg)?.[1])
    // 10:30–12:20 covers two periods, 13:30–14:20 one
    expect(height('b0') + 6).toBe((height('b1') + 6) * 2)
  })

  it('lists the course key with sections and credits, and the footer', () => {
    const { svg } = buildTimetableSvg(input())
    expect(svg).toContain('Software Engineering')
    expect(svg).toContain('02N · 02P · 5 cr')
    expect(svg).toContain('A plan from BYTAN. Register in the SDU portal yourself')
  })

  it('adds Saturday only when a class is on it', () => {
    const { svg } = buildTimetableSvg(
      input({ meetings: [m('INF351-02N', 'lecture', 'sat', '10:30', '11:20', 'C-1')] }),
    )
    expect(svg).toContain('>Sat<')
  })

  it('moves classes outside the periods or without a time into notes', () => {
    const { svg } = buildTimetableSvg(
      input({ meetings: [m('INF351-02N', 'lecture', 'mon', '07:00', '07:50', 'C-201')] }),
    )
    expect(svg).toContain('INF351 02N · Mon · 07:00–07:50: outside the shown periods')
    expect(svg).toContain('INF351-02P: meeting time not announced')
    expect(svg).not.toContain('>Lec ·')
  })

  it('adds a note for each course the timetable could not place', () => {
    const { svg } = buildTimetableSvg(
      input({
        unplaced: [{ code: 'INF361', reason: 'conflict', filters: [], conflicts_with: ['INF351'] }],
        text: {
          ...input().text,
          unplaced: (code, reason) => `${code}: not placed (${reason})`,
        },
      }),
    )
    expect(svg).toContain('INF361: not placed (conflict)')
  })

  it.each(['', 'x'])('cuts a long title between characters, not inside an emoji (%j)', (lead) => {
    const { svg } = buildTimetableSvg(
      input({ courses: [course('INF351', `${lead}${'😀'.repeat(120)}`, 5)] }),
    )
    expect(svg).toContain('…')
    expect(() => encodeURIComponent(svg)).not.toThrow()
  })

  it('carries nothing about the student and escapes text', () => {
    const { svg } = buildTimetableSvg(input({ courses: [course('INF351', 'Data <b> & "x"', 3)] }))
    expect(svg).not.toMatch(/student|@/i)
    expect(svg).toContain('Data &#60;b&#62; &#38; &#34;x&#34;')
  })
})
