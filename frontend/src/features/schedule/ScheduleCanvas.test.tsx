import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ScheduleCanvas, type PlanStep } from '@/features/schedule/ScheduleCanvas'
import type { ScheduleSection } from '@/features/schedule/types'
import { WeekCalendar } from '@/features/schedule/WeekCalendar'

const DB: ScheduleSection = {
  id: 'db',
  course: 'Database Systems',
  code: 'INF321',
  teacher: 'A. Nurpeisov',
  day: 'Mon',
  slot: 2,
  slots: 2,
  kind: 'required',
}
const ML: ScheduleSection = {
  id: 'ml',
  course: 'Machine Learning',
  code: 'INF431',
  teacher: 'B. Omirzak',
  day: 'Tue',
  slot: 6,
  slots: 1,
  kind: 'elective',
}

afterEach(() => {
  vi.useRealTimers()
})

const STEPS: PlanStep[] = [
  { label: 'Required sections', done: true },
  { label: 'One elective', done: false },
  { label: 'Review timetable', done: false },
]

function renderCanvas(sections: ScheduleSection[] = [DB, ML]) {
  const props = { onCollapse: vi.fn(), onToggleExpand: vi.fn(), onArrivalEnd: vi.fn() }
  render(
    <ScheduleCanvas
      sections={sections}
      steps={STEPS}
      expanded={false}
      arriving={false}
      headingRef={createRef<HTMLHeadingElement>()}
      {...props}
    />,
  )
  return props
}

describe('ScheduleCanvas', () => {
  it("empty: says why the week is empty and what fills it, over the week's own frame", () => {
    renderCanvas([])

    // jsdom renders both the wide and the narrow form (the switch is a container query).
    expect(screen.getAllByText('Your week is empty')).toHaveLength(2)
    expect(screen.getAllByText(/the sections you pick land here/)).toHaveLength(2)
    // The grid is still there, with nothing in it.
    expect(within(screen.getByRole('list', { name: 'Monday' })).queryByRole('listitem')).toBeNull()
  })

  it('an empty week shows the 08:30 to 16:30 frame and no evening rows', () => {
    renderCanvas([])

    expect(screen.getByText('08:30')).toBeInTheDocument()
    expect(screen.getByText('16:30')).toBeInTheDocument()
    expect(screen.getByText('17:20')).toBeInTheDocument()
    expect(screen.queryByText('17:30')).not.toBeInTheDocument()
  })

  it('an evening section makes the rows down to its slot appear', () => {
    renderCanvas([{ ...DB, id: 'late', slot: 13, slots: 2 }])

    expect(screen.getByText('17:30')).toBeInTheDocument()
    expect(screen.getByText('21:30')).toBeInTheDocument()
    expect(screen.getByText('23:20')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Monday' })).toHaveTextContent('21:30–23:20')
  })

  it('a Saturday section renders in the Saturday list', () => {
    renderCanvas([{ ...DB, id: 'sat', day: 'Sat' }])

    const saturday = screen.getByRole('list', { name: 'Saturday' })
    expect(within(saturday).getByRole('listitem')).toHaveTextContent('Database Systems')
    expect(screen.getByRole('region', { name: 'Saturday' })).toBeInTheDocument()
  })

  it('a section over several slots is one block, not one card per slot', () => {
    renderCanvas([{ ...DB, slot: 0, slots: 3 }])

    const monday = screen.getByRole('list', { name: 'Monday' })
    expect(within(monday).getAllByRole('listitem')).toHaveLength(1)
    expect(within(monday).getByRole('listitem')).toHaveTextContent('08:30–11:20')
    expect(within(monday).getByRole('listitem')).toHaveStyle({ gridRow: '1 / span 3' })
  })

  it("highlights today's column, and nothing on a Sunday", () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 30, 12)) // Wednesday
    const { unmount } = render(<WeekCalendar sections={[]} />)
    expect(screen.getByText('Wed')).toHaveClass('text-[var(--color-primary)]')
    expect(screen.getByText('Tue')).not.toHaveClass('text-[var(--color-primary)]')
    unmount()

    vi.setSystemTime(new Date(2026, 9, 4, 12)) // Sunday
    render(<WeekCalendar sections={[]} />)
    for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) {
      expect(screen.getByText(day)).not.toHaveClass('text-[var(--color-primary)]')
    }
  })

  it('states the plan in words, not only with check marks', () => {
    renderCanvas()

    const plan = screen.getByRole('list', { name: 'Registration plan' })
    expect(within(plan).getByText(/Required sections/)).toHaveTextContent('Required sections, done')
    expect(within(plan).getByText(/One elective/)).toHaveTextContent('One elective, to do')
  })

  it('shows the figures, weekly hours as the sum of the sections on screen', () => {
    renderCanvas()

    expect(screen.getByText('Sections').nextElementSibling).toHaveTextContent('2')
    // Two slots plus one.
    expect(screen.getByText('Hours a week').nextElementSibling).toHaveTextContent('3')
  })

  it('the calendar is readable as lists by day, with the kind in words', () => {
    renderCanvas()

    const monday = screen.getByRole('list', { name: 'Monday' })
    const item = within(monday).getByRole('listitem')
    expect(item).toHaveTextContent('Database Systems')
    expect(item).toHaveTextContent('INF321')
    expect(item).toHaveTextContent('10:30–12:20')
    expect(item).toHaveTextContent('Required')

    const tuesday = screen.getByRole('list', { name: 'Tuesday' })
    // A one-hour section has no room for the teacher line, so a screen reader gets it instead.
    expect(within(tuesday).getByRole('listitem')).toHaveTextContent('Elective, B. Omirzak')
    expect(within(screen.getByRole('list', { name: 'Friday' })).queryByRole('listitem')).toBeNull()
  })

  it('the phone agenda lists only days with classes', () => {
    renderCanvas()

    // Named once, by the day's own heading.
    expect(screen.getByRole('region', { name: 'Monday' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Tuesday' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Wednesday' })).not.toBeInTheDocument()
  })

  it('names the legend and hands expand/collapse to the page', async () => {
    const user = userEvent.setup()
    const { onCollapse, onToggleExpand } = renderCanvas()

    const legend = screen.getByRole('list', { name: 'Legend' })
    expect(legend).toHaveTextContent('Required')
    expect(legend).toHaveTextContent('Elective')

    await user.click(screen.getByRole('button', { name: 'Expand schedule' }))
    await user.click(screen.getByRole('button', { name: 'Collapse schedule' }))
    expect(onToggleExpand).toHaveBeenCalledOnce()
    expect(onCollapse).toHaveBeenCalledOnce()
  })
})
