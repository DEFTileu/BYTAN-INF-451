import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ScheduleDemoPage } from './ScheduleDemoPage'

function show(scenario: string) {
  render(
    <MemoryRouter initialEntries={[`/demo/schedule/${scenario}`]}>
      <Routes>
        <Route path="/demo/schedule/:scenario" element={<ScheduleDemoPage />} />
      </Routes>
    </MemoryRouter>,
  )
}
it('shows the empty plan and links to independently addressable scenarios', () => {
  show('empty')
  expect(screen.getByText('No sections selected yet')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Timetable conflict' })).toHaveAttribute(
    'href',
    '/demo/schedule/conflict',
  )
})
it('retries a synthetic revision error locally', async () => {
  show('stale')
  await userEvent.click(screen.getByRole('button', { name: 'Reload saved draft' }))
  expect(
    screen.queryByText('This draft changed in another tab. Reload its saved version.'),
  ).not.toBeInTheDocument()
})
it('applies a preview to demo state and removes the preview', async () => {
  show('alternatives')
  await userEvent.click(screen.getByRole('button', { name: 'Apply variant 1' }))
  expect(screen.queryByRole('button', { name: 'Apply variant 1' })).not.toBeInTheDocument()
  expect(screen.getByText('Demo state updated locally.')).toBeInTheDocument()
})
it('resets scenario state when navigating to a different demo', async () => {
  show('conflict')
  await userEvent.click(screen.getByRole('button', { name: 'Edit saved plan' }))
  expect(
    within(screen.getByRole('region', { name: 'Draft checks' })).getByText(/Timetable conflict:/),
  ).toBeInTheDocument()
  await userEvent.click(screen.getByRole('link', { name: 'Empty plan' }))
  expect(screen.getByText('No sections selected yet')).toBeInTheDocument()
})

it('rejects inherited scenario names', () => {
  show('__proto__')
  expect(screen.getByRole('heading', { name: 'Unknown demo' })).toBeInTheDocument()
})
it('removes a synthetic unavailable selection', async () => {
  show('unavailable')
  await userEvent.click(screen.getByRole('button', { name: 'Edit saved plan' }))
  await userEvent.click(screen.getByRole('button', { name: 'Remove unavailable INF271-removed' }))
  expect(screen.queryByText('Unavailable selection: INF271-removed')).not.toBeInTheDocument()
})

it('keeps a timetable preview free of editor forms and saved-plan duplication', () => {
  show('alternatives')
  expect(screen.getByRole('button', { name: 'Variant 1' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('region', { name: 'Weekly meeting grid' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Draft preferences' })).not.toBeInTheDocument()
  expect(
    screen.queryByRole('textbox', { name: 'Your comment on this draft' }),
  ).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Check draft' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Edit saved plan' })).not.toBeInTheDocument()
})
