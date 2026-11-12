import { downloadScheduleImage } from '@/features/schedule/downloadScheduleImage'
vi.mock('@/features/schedule/downloadScheduleImage', () => ({
  downloadScheduleImage: vi.fn().mockResolvedValue(undefined),
}))
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { BuildCanvasView } from '@/features/schedule/BuildCanvasView'
import { RANKED, SECTION_A, SECTION_B } from '@/features/schedule/variantFixtures'

const PREFS = { earliest_start: '10:00', preferred_free_days: ['friday' as const] }

it('shows a skeleton matching the layout while a build runs with nothing to show yet', () => {
  render(<BuildCanvasView chatBusy />)
  expect(screen.getByRole('status', { name: 'Working on your request' })).toBeInTheDocument()
})

it('renders nothing while idle with no result', () => {
  render(<BuildCanvasView chatBusy={false} />)
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  expect(screen.queryByRole('group')).not.toBeInTheDocument()
})

it('shows the incomplete-data state instead of a timetable or a no-timetable claim', () => {
  render(
    <BuildCanvasView
      chatBusy={false}
      incompleteBuild={{ sectionIds: ['INF271-01N'], courseCodes: ['INF271'] }}
      onChangeCourses={() => {}}
    />,
  )
  expect(screen.getByText('Data incomplete: timetable not built')).toBeInTheDocument()
  expect(screen.queryByText('No feasible variant returned')).not.toBeInTheDocument()
})

it('shows the variants view with the best marked, reasons, schedule and a view-only line', () => {
  render(<BuildCanvasView result={RANKED} chatBusy={false} preferences={PREFS} language="en" />)
  const tabs = screen.getByRole('group', { name: 'Choose timetable variant' })
  expect(
    within(tabs).getByRole('button', { name: 'Variant 1, best match, 2 of 3 preferences met' }),
  ).toHaveAttribute('aria-pressed', 'true')
  expect(
    within(tabs).getByRole('button', { name: 'Variant 2, 1 of 3 preferences met' }),
  ).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByText('Best match')).toBeInTheDocument()
  expect(screen.getAllByText('Earliest start: 10:00').length).toBeGreaterThan(0)
  expect(screen.getAllByText('Nothing starts before 10:00').length).toBeGreaterThan(0)
  expect(screen.getAllByText(/View only: nothing here is saved/).length).toBeGreaterThan(0)
  expect(screen.getByText('Test Teacher A')).toBeInTheDocument()
})

it('offers no apply, choose or save control', () => {
  render(<BuildCanvasView result={RANKED} chatBusy={false} onChangePreferences={() => {}} />)
  const names = screen
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label') ?? button.textContent ?? '')
  expect(names.join('|')).not.toMatch(/apply|choose this|save/i)
})

it('switches variants, announces the switch, and downloads the shown variant', async () => {
  const user = userEvent.setup()
  render(<BuildCanvasView result={RANKED} chatBusy={false} />)
  expect(screen.getByText('Variants ready: 2. Best match: Variant 1.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /^Variant 2/ }))
  expect(screen.getByRole('button', { name: /^Variant 2/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('Test Teacher B')).toBeInTheDocument()
  expect(screen.queryByText('Test Teacher A')).not.toBeInTheDocument()
  expect(screen.getByText('Preview · Variant 2. 1 of 3 preferences met')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Download timetable' }))
  expect(downloadScheduleImage).toHaveBeenCalledWith(
    [SECTION_B],
    expect.any(Array),
    'BYTAN · Variant 2',
  )
  expect(SECTION_A.id).not.toBe(SECTION_B.id)
})

it('renders both the narrow list and the wide table, hidden by container width', () => {
  render(<BuildCanvasView result={RANKED} chatBusy={false} />)
  const table = screen.getByRole('table', { name: 'Preferences met by each variant' })
  expect(table.parentElement?.className).toMatch(/hidden .*@min-\[42rem\]:block/)
  const list = screen.getByRole('region', { name: 'Why this rank' })
  expect(list.parentElement?.className).toContain('@min-[42rem]:hidden')
})

it('reads tied variants as tied for best', () => {
  const tied = {
    ...RANKED,
    timetables: (RANKED.timetables ?? []).map((item) => ({ ...item, score: 5 })),
  }
  render(<BuildCanvasView result={tied} chatBusy={false} />)
  expect(screen.getByText('Tied for best')).toBeInTheDocument()
  expect(screen.getByText('Variants ready: 2. Variant 1 is tied for best.')).toBeInTheDocument()
})

it('shows the no-timetable cause and its action when nothing was found', async () => {
  const onChangeCourses = vi.fn()
  render(
    <BuildCanvasView
      chatBusy={false}
      result={{
        found: false,
        combinations_examined: 0,
        blocking_course_sets: [{ courses: ['A1', 'B2', 'C3'], explanation: 'No three fit.' }],
      }}
      onChangeCourses={onChangeCourses}
    />,
  )
  expect(
    screen.getByText('These courses cannot be scheduled together: A1, B2, C3'),
  ).toBeInTheDocument()
  await userEvent.setup().click(screen.getByRole('button', { name: 'Change courses' }))
  expect(onChangeCourses).toHaveBeenCalledOnce()
})

it('keeps the previous result and adds a status row, with actions disabled, while a new turn runs', () => {
  render(
    <BuildCanvasView result={RANKED} chatBusy preferences={PREFS} onChangePreferences={() => {}} />,
  )
  expect(screen.getByRole('status', { name: '' })).toHaveTextContent('Working on your request')
  expect(screen.getByRole('button', { name: 'Change preferences' })).toBeDisabled()
  expect(screen.getByText('Test Teacher A')).toBeInTheDocument()
})
