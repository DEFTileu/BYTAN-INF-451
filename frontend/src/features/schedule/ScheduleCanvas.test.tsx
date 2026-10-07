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
const STEPS: PlanStep[] = [
  { label: 'Required sections', done: true },
  { label: 'One elective', done: false },
  { label: 'Review timetable', done: false },
]

function renderCanvas(sections: ScheduleSection[] = [DB, ML]) {
  const props = {
    onCollapse: vi.fn(),
    onToggleExpand: vi.fn(),
    onArrivalEnd: vi.fn(),
    onNoteChange: vi.fn(),
  }
  render(
    <ScheduleCanvas
      sections={sections}
      steps={STEPS}
      expanded={false}
      arriving={false}
      headingRef={createRef<HTMLHeadingElement>()}
      note=""
      {...props}
    />,
  )
  return props
}

describe('ScheduleCanvas', () => {
  it('labels the data as a sample and never claims zero conflicts or eligibility', () => {
    renderCanvas()

    expect(screen.getByText(/Sample draft · 2 selected sections/)).toBeInTheDocument()
    expect(
      screen.getByText(
        /Conflicts, prerequisites, seats and registration availability have not been verified/,
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText('0 conflicts')).not.toBeInTheDocument()
    expect(screen.queryByText('Live canvas')).not.toBeInTheDocument()
  })

  it('shows a compact decision summary and complete section details by day', () => {
    renderCanvas()

    expect(screen.getByText(/2 sections · 3 class periods · 2 days/)).toBeInTheDocument()
    expect(screen.getByText(/Next step:/).parentElement).toHaveTextContent('One elective')
    const monday = screen.getByRole('region', { name: 'Monday' })
    expect(monday).toHaveTextContent('Database Systems')
    expect(monday).toHaveTextContent('INF321 · 10:30–12:20')
    expect(monday).toHaveTextContent('A. Nurpeisov')
    expect(screen.getByRole('region', { name: 'Tuesday' })).toHaveTextContent('B. Omirzak')
    expect(screen.queryByRole('region', { name: 'Wednesday' })).not.toBeInTheDocument()
  })

  it('keeps the large grid optional, and can expand and collapse the pane', async () => {
    const user = userEvent.setup()
    const { onCollapse, onToggleExpand } = renderCanvas()

    expect(screen.queryByRole('list', { name: 'Monday' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show weekly grid' }))
    expect(screen.getByRole('button', { name: 'Hide weekly grid' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(
      within(screen.getByRole('list', { name: 'Monday' })).getByRole('listitem'),
    ).toHaveTextContent('Database Systems')
    await user.click(screen.getByRole('button', { name: 'Hide weekly grid' }))
    expect(screen.queryByRole('list', { name: 'Monday' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Expand schedule' }))
    await user.click(screen.getByRole('button', { name: 'Collapse schedule' }))
    expect(onToggleExpand).toHaveBeenCalledOnce()
    expect(onCollapse).toHaveBeenCalledOnce()
  })

  it('explains an empty schedule and gives a route back to choosing sections', async () => {
    const user = userEvent.setup()
    const { onCollapse } = renderCanvas([])

    expect(screen.getByRole('heading', { name: 'No sections selected yet' })).toBeInTheDocument()
    expect(screen.getByText(/Choose sections in the assistant/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show weekly grid' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Choose sections' }))
    expect(onCollapse).toHaveBeenCalledOnce()
  })

  it('handles a late or Saturday class without inventing conflict status', () => {
    renderCanvas([{ ...DB, id: 'late', day: 'Sat', slot: 13, slots: 2 }])

    const saturday = screen.getByRole('region', { name: 'Saturday' })
    expect(saturday).toHaveTextContent('21:30–23:20')
    expect(saturday).toHaveTextContent('Database Systems')
    expect(screen.queryByRole('region', { name: 'Monday' })).not.toBeInTheDocument()
  })

  it('shows a private user comment field without sending it to SDU', async () => {
    const user = userEvent.setup()
    const { onNoteChange } = renderCanvas()

    const note = screen.getByRole('textbox', { name: 'Your comment on this draft' })
    expect(note).toHaveAccessibleDescription(/not sent to SDU or the assistant/)
    await user.type(note, 'Friday')
    expect(onNoteChange).toHaveBeenCalled()
    expect(onNoteChange).toHaveBeenLastCalledWith('y')
  })
})
