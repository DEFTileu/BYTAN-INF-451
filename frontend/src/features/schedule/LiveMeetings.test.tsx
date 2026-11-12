import { fireEvent, render, screen, within } from '@testing-library/react'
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
  it('labels each meeting with its course, section kind and number', () => {
    render(<LiveMeetings sections={[SECTION, { ...OTHER, kind: 'P', number: '15' }]} />)
    const sunday = screen.getByRole('region', { name: 'Sunday' })
    expect(within(sunday).getByText(/CSS410 · N-01/)).toHaveTextContent('lecture')
    expect(within(sunday).getByText(/CSS411 · P-15/)).toHaveTextContent('practice')
    expect(screen.queryByText(/CSS410-01N/)).not.toBeInTheDocument()
  })
  it('shows every actual meeting, Sunday, room absence and missing-time sections', () => {
    render(<LiveMeetings sections={[SECTION, { ...OTHER, slots: [] }]} />)
    expect(screen.getByRole('region', { name: 'Sunday' })).toHaveTextContent('09:15–10:35 · C-201')
    expect(screen.getByRole('region', { name: 'Monday' })).toHaveTextContent(
      '13:20–14:40 · Room not announced',
    )
    expect(screen.getByRole('region', { name: 'Time not announced' })).toHaveTextContent(
      'CSS411 · N-01',
    )
  })
  it('keeps reported conflicts visible in the table', () => {
    render(<LiveWeekCalendar sections={[SECTION, OTHER]} conflicts={[CONFLICT]} />)
    const sunday = screen.getByRole('list', { name: 'Sunday grid meetings' })
    expect(sunday).toHaveTextContent('CSS410')
    expect(sunday).toHaveTextContent('CSS411')
    expect(screen.getByText(CONFLICT.description)).toBeInTheDocument()
  })
  it('places sequential meetings full width with exact labels on the compressed period scale', () => {
    const later = {
      ...OTHER,
      slots: [{ weekday: 'sunday', start: '11:40:00', end: '12:20:00', room: 'D-100' }],
    }
    render(<LiveWeekCalendar sections={[SECTION, later]} />)
    const items = within(screen.getByRole('list', { name: 'Sunday grid meetings' })).getAllByRole(
      'listitem',
    )
    expect(items[0]).toHaveStyle({ gridRow: '41 / span 52', gridColumn: '1' })
    expect(items[1]).toHaveStyle({ gridRow: '142 / span 35', gridColumn: '1' })
  })
})

it('shows all eleven period labels and preserves meetings outside their range', () => {
  render(
    <LiveWeekCalendar
      sections={[
        SECTION,
        { ...OTHER, slots: [{ weekday: 'monday', start: '19:30:00', end: '20:20:00' }] },
      ]}
    />,
  )
  expect(screen.getByText('08:30–09:20')).toBeInTheDocument()
  expect(screen.getByText('09:30–10:20')).toBeInTheDocument()
  expect(screen.getByText('18:30–19:20')).toBeInTheDocument()
  expect(
    screen.getByRole('region', { name: 'Meetings outside displayed periods' }),
  ).toHaveTextContent('19:30–20:20')
})

it('fills exactly one row for a standard lesson', () => {
  render(
    <LiveWeekCalendar
      sections={[
        { ...SECTION, slots: [{ weekday: 'monday', start: '09:30:00', end: '10:20:00' }] },
      ]}
    />,
  )
  const item = within(screen.getByRole('list', { name: 'Monday grid meetings' })).getByRole(
    'listitem',
  )
  expect(item).toHaveStyle({ gridRow: '45 / span 44' })
  expect(item).toHaveTextContent('09:30–10:20')
  expect(item).toHaveAttribute('title', expect.stringContaining('Test Teacher'))
})

it('retains a meeting wholly inside a compressed break as visible text', () => {
  render(
    <LiveWeekCalendar
      sections={[
        {
          ...SECTION,
          slots: [{ weekday: 'monday', start: '09:20:00', end: '09:30:00', room: 'C-201' }],
        },
      ]}
    />,
  )
  expect(screen.getByRole('region', { name: 'Meetings during period breaks' })).toHaveTextContent(
    '09:20–09:30',
  )
})

it('reveals full meeting details by activation and closes with Escape', () => {
  render(<LiveWeekCalendar sections={[SECTION]} />)
  const button = screen.getByRole('button', { name: 'Details: CSS410 N-01, 09:15–10:35' })
  fireEvent.click(button)
  expect(screen.getByRole('region', { name: 'Meeting details' })).toHaveTextContent(
    'Test Teacher · C-201',
  )
  expect(button).toHaveAttribute('aria-expanded', 'true')
  fireEvent.keyDown(button, { key: 'Escape' })
  expect(screen.queryByRole('region', { name: 'Meeting details' })).not.toBeInTheDocument()
})
