import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { SectionRead } from '@/api/generated'
import { LiveMeetings } from '@/features/schedule/LiveMeetings'
import { LiveWeekCalendar } from '@/features/schedule/LiveWeekCalendar'

const SECTION: SectionRead = {
  id: 'CSS410-01N',
  course_code: 'CSS410',
  kind: 'N',
  number: '01',
  instructor: 'Test Teacher',
  capacity: 20,
  enrolled: 10,
  free_seats: 10,
  slots: [
    { weekday: 'sunday', start: '09:15:00', end: '10:35:00', room: 'C-201' },
    { weekday: 'monday', start: '13:20:00', end: '14:40:00', room: null },
  ],
}
const OTHER: SectionRead = {
  ...SECTION,
  id: 'CSS411-01N',
  course_code: 'CSS411',
  slots: [{ weekday: 'sunday', start: '09:40:00', end: '10:20:00', room: 'D-100' }],
}
const CONFLICT = {
  first_section_id: SECTION.id,
  second_section_id: OTHER.id,
  first_slot: SECTION.slots?.[0] ?? { weekday: 'sunday', start: '09:15:00', end: '10:35:00' },
  second_slot: OTHER.slots?.[0] ?? { weekday: 'sunday', start: '09:40:00', end: '10:20:00' },
  description: 'Sunday 09:40–10:20 overlaps',
}

describe('normalized live timetable presentation', () => {
  it('shows every actual meeting, Sunday, room absence and missing-time sections', () => {
    render(<LiveMeetings sections={[SECTION, { ...OTHER, slots: [] }]} />)
    expect(screen.getByRole('region', { name: 'Sunday' })).toHaveTextContent('09:15–10:35 · C-201')
    expect(screen.getByRole('region', { name: 'Monday' })).toHaveTextContent(
      '13:20–14:40 · Room not announced',
    )
    expect(screen.getByRole('region', { name: 'Time not announced' })).toHaveTextContent(
      'CSS411-01N',
    )
  })
  it('falls back to a readable agenda for reported conflicts without squeezing sections into lanes', () => {
    render(<LiveWeekCalendar sections={[SECTION, OTHER]} conflicts={[CONFLICT]} />)
    const sunday = screen.getByRole('region', { name: 'Sunday' })
    expect(sunday).toHaveTextContent('CSS410-01N')
    expect(sunday).toHaveTextContent('CSS411-01N')
    expect(within(sunday).getAllByText(/Timetable conflict/)).toHaveLength(2)
    expect(screen.getByText('Conflicting meetings shown as a readable agenda')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Sunday grid meetings' })).not.toBeInTheDocument()
  })
  it('places sequential meetings full width at their exact minute offsets', () => {
    const later = {
      ...OTHER,
      slots: [{ weekday: 'sunday', start: '11:40:00', end: '12:20:00', room: 'D-100' }],
    }
    render(<LiveWeekCalendar sections={[SECTION, later]} />)
    const items = within(screen.getByRole('list', { name: 'Sunday grid meetings' })).getAllByRole(
      'listitem',
    )
    expect(items[0]).toHaveStyle({ gridRow: '16 / span 80', gridColumn: '1' })
    expect(items[1]).toHaveStyle({ gridRow: '161 / span 40', gridColumn: '1' })
  })
})
