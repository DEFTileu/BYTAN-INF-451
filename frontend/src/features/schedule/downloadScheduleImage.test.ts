import { scheduleImageSvg } from './downloadScheduleImage'
import type { SectionRead } from '@/api/generated'

const section: SectionRead = {
  id: 'INF271-01N',
  course_code: 'INF271',
  kind: 'N',
  number: '01',
  capacity: 20,
  enrolled: 10,
  free_seats: 10,
  instructor: '<script>alert(1)</script>',
  slots: [{ weekday: 'monday', start: '09:30:00', end: '10:20:00', room: 'A & B' }],
}
it('exports eleven periods and selected meeting facts with escaped data and uncertainty notes', () => {
  const svg = scheduleImageSvg(
    [section],
    ['Search incomplete; more alternatives may exist.'],
    'Variant 2',
  )
  expect(svg).toContain('08:30–09:20')
  expect(svg).toContain('18:30–19:20')
  expect(svg).toContain('09:30–10:20')
  expect(svg).toContain('INF271-01N')
  expect(svg).toContain('A &amp; B')
  expect(svg).not.toContain('<script>')
  expect(svg).toContain('Search incomplete')
})
it('retains Sunday, off-range meetings and missing-time sections in exported facts', () => {
  const svg = scheduleImageSvg(
    [
      { ...section, slots: [{ weekday: 'sunday', start: '19:30:00', end: '20:20:00' }] },
      { ...section, id: 'INF271-02N', slots: [] },
    ],
    [],
    'Preview',
  )
  expect(svg).toContain('Sunday')
  expect(svg).toContain('19:30–20:20')
  expect(svg).toContain('outside displayed periods')
  expect(svg).toContain('meeting time not announced')
})

it('retains meetings wholly inside a period break', () => {
  const svg = scheduleImageSvg(
    [{ ...section, slots: [{ weekday: 'monday', start: '09:20:00', end: '09:30:00' }] }],
    [],
    'Preview',
  )
  expect(svg).toContain('09:20–09:30')
  expect(svg).toContain('between displayed periods')
})
