import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { ScheduleCanvas, type PlanStep } from '@/features/schedule/ScheduleCanvas'
import type { ScheduleSection } from '@/features/schedule/types'

const DB: ScheduleSection = {
  id: 'db',
  course: 'Database Systems',
  code: 'INF321',
  teacher: 'A. Nurpeisov',
  day: 'Mon',
  start: 10,
  end: 12,
  kind: 'required',
}
const ML: ScheduleSection = {
  id: 'ml',
  course: 'Machine Learning',
  code: 'INF431',
  teacher: 'B. Omirzak',
  day: 'Tue',
  start: 14,
  end: 15,
  kind: 'elective',
}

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

  it('a class before 9:00 extends the grid instead of being cut off', () => {
    renderCanvas([{ ...DB, id: 'early', start: 8, end: 10 }])

    expect(screen.getByText('8:00')).toBeInTheDocument()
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
    // 10–12 plus 14–15.
    expect(screen.getByText('Hours a week').nextElementSibling).toHaveTextContent('3')
  })

  it('the calendar is readable as lists by day, with the kind in words', () => {
    renderCanvas()

    const monday = screen.getByRole('list', { name: 'Monday' })
    const item = within(monday).getByRole('listitem')
    expect(item).toHaveTextContent('Database Systems')
    expect(item).toHaveTextContent('INF321')
    expect(item).toHaveTextContent('10:00–12:00')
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
