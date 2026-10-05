import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { ScheduleCanvas, type PlanStep } from '@/features/schedule/ScheduleCanvas'
import { scheduleMeetings, type ScheduleSection } from '@/features/schedule/types'
import { WeekCalendar } from '@/features/schedule/WeekCalendar'

const DB: ScheduleSection = {
  id: 'db:0',
  sectionId: 'db',
  course: 'Database Systems',
  code: 'INF321',
  teacher: 'A. Nurpeisov',
  day: 'Mon',
  start: '10:35:00',
  end: '12:10:00',
  sectionLabel: 'N 04',
  room: 'B302',
  kind: 'required',
}
const ML: ScheduleSection = {
  id: 'ml:0',
  sectionId: 'ml',
  course: 'Machine Learning',
  code: 'INF431',
  teacher: 'B. Omirzak',
  day: 'Tue',
  start: '14:15:00',
  end: '15:05:00',
  sectionLabel: 'P 15',
  kind: 'elective',
}
const STEPS: PlanStep[] = [
  { label: 'Choose courses', done: true },
  { label: 'Academic checks', done: false },
]
function renderCanvas(sections: ScheduleSection[] = [DB, ML], feasible = false) {
  const props = { onCollapse: vi.fn(), onToggleExpand: vi.fn(), onArrivalEnd: vi.fn() }
  render(
    <ScheduleCanvas
      sections={sections}
      steps={STEPS}
      feasible={feasible}
      expanded={false}
      arriving={false}
      headingRef={createRef<HTMLHeadingElement>()}
      {...props}
    />,
  )
  return props
}

describe('ScheduleCanvas', () => {
  it('explains how to populate an empty week without a canned assistant question', () => {
    renderCanvas([])
    expect(screen.getAllByText('Your week is empty')).toHaveLength(2)
    expect(screen.getAllByText(/Build a timetable to see the returned sections/)).toHaveLength(2)
    expect(within(screen.getByRole('list', { name: 'Monday' })).queryByRole('listitem')).toBeNull()
    expect(screen.getByText('Conflicts').nextElementSibling).toHaveTextContent('Not checked')
  })
  it('positions events by exact returned minutes without rounding to SDU slots', () => {
    renderCanvas([DB])
    const item = within(screen.getByRole('list', { name: 'Monday' })).getByRole('listitem')
    expect(item).toHaveTextContent('10:35–12:10')
    expect(item).toHaveStyle({ top: `${(155 / 60) * 4}rem`, height: `${(95 / 60) * 4}rem` })
    expect(item).toHaveTextContent('INF321 · N 04')
    expect(item).toHaveTextContent('B302')
  })
  it('extends the frame for early and evening meetings', () => {
    renderCanvas([{ ...DB, start: '07:25', end: '23:20' }])
    expect(screen.getByText('07:00')).toBeInTheDocument()
    expect(screen.getByText('23:00')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Monday' })).toHaveTextContent('07:25–23:20')
  })
  it('keeps seconds when a returned meeting is not on a whole minute', () => {
    renderCanvas([{ ...DB, start: '10:35:30', end: '12:10:45' }])
    expect(screen.getByRole('list', { name: 'Monday' })).toHaveTextContent('10:35:30–12:10:45')
  })
  it('maps every meeting of a section to the calendar, including rooms', () => {
    const meetings = scheduleMeetings(
      [
        {
          id: 'sec',
          course_code: 'INF321',
          kind: 'N',
          number: '04',
          instructor: 'A. Nurpeisov',
          capacity: 30,
          enrolled: 10,
          free_seats: 20,
          slots: [
            { weekday: 'monday', start: '09:10', end: '10:00', room: 'A101' },
            { weekday: 'friday', start: '14:20', end: '15:10', room: 'B302' },
          ],
        },
      ],
      [{ code: 'INF321', title: 'Database Systems', credits: 6, kind: 'mandatory' }],
    )
    renderCanvas(meetings, true)
    expect(screen.getByRole('list', { name: 'Monday' })).toHaveTextContent('09:10–10:00')
    expect(screen.getByRole('list', { name: 'Friday' })).toHaveTextContent('14:20–15:10')
    expect(screen.getByText('Sections').nextElementSibling).toHaveTextContent('1')
    expect(screen.getByText('Returned timetable · 1 sections · 2 meetings')).toBeInTheDocument()
    expect(screen.getByText('Conflicts').nextElementSibling).toHaveTextContent('None found')
  })
  it('keeps unrecognized weekdays visible in textual agendas', () => {
    renderCanvas([{ ...DB, day: 'special-day' }])
    expect(screen.getAllByRole('region', { name: 'special-day' })).toHaveLength(2)
    expect(screen.getByText('Additional meetings with unrecognized weekdays')).toBeInTheDocument()
  })
  it('supports Sunday and explicit today highlighting', () => {
    render(<WeekCalendar sections={[{ ...DB, day: 'Sun' }]} today="Sun" />)
    expect(screen.getByText('Sun')).toHaveClass('text-[var(--color-primary)]')
    expect(screen.getByRole('list', { name: 'Sunday' })).toHaveTextContent('10:35–12:10')
  })
  it('counts meeting duration from actual times and states progress in words', () => {
    renderCanvas()
    expect(screen.getByText('Meeting hours').nextElementSibling).toHaveTextContent('2.42')
    const plan = screen.getByRole('list', { name: 'Registration plan' })
    expect(plan).toHaveTextContent('Choose courses, done')
    expect(plan).toHaveTextContent('Academic checks, to do')
  })
  it('uses a day agenda and hands expand/collapse controls to the workspace', async () => {
    const props = renderCanvas()
    expect(screen.getByRole('region', { name: 'Monday' })).toHaveTextContent('10:35–12:10')
    expect(screen.getByRole('region', { name: 'Tuesday' })).toHaveTextContent('14:15–15:05')
    expect(screen.queryByRole('region', { name: 'Wednesday' })).not.toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Expand schedule' }))
    await user.click(screen.getByRole('button', { name: 'Collapse schedule' }))
    expect(props.onToggleExpand).toHaveBeenCalledOnce()
    expect(props.onCollapse).toHaveBeenCalledOnce()
  })
})
