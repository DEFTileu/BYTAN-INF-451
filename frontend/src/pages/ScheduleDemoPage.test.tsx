import { vi } from 'vitest'
import { downloadScheduleImage } from '@/features/schedule/downloadScheduleImage'
vi.mock('@/features/schedule/downloadScheduleImage', () => ({
  downloadScheduleImage: vi.fn().mockResolvedValue(undefined),
}))
import { render, screen } from '@testing-library/react'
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
  expect(screen.getByText('No timetable yet')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Timetable conflict' })).toHaveAttribute(
    'href',
    '/demo/schedule/conflict',
  )
})
it('retries a synthetic revision error locally', async () => {
  show('stale')
  await userEvent.click(screen.getByRole('button', { name: /Reload|Retry/ }))
  expect(
    screen.queryByText('This draft changed in another tab. Reload its saved version.'),
  ).not.toBeInTheDocument()
})
it('downloads the selected variant and keeps it visible without applying demo state', async () => {
  show('alternatives')
  await userEvent.click(screen.getByRole('button', { name: 'Variant 2' }))
  await userEvent.click(screen.getByRole('button', { name: 'Download timetable' }))
  expect(downloadScheduleImage).toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Variant 2' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByText('Demo state updated locally.')).not.toBeInTheDocument()
})
it('resets scenario state when navigating to a different demo', async () => {
  show('conflict')
  expect(screen.getByRole('region', { name: 'Weekly meeting grid' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('link', { name: 'Empty timetable' }))
  expect(screen.getByText('No timetable yet')).toBeInTheDocument()
})

it('rejects inherited scenario names', () => {
  show('__proto__')
  expect(screen.getByRole('heading', { name: 'Unknown demo' })).toBeInTheDocument()
})
it('reports unavailable sections without offering draft editing', () => {
  show('unavailable')
  expect(screen.getByRole('region', { name: 'Weekly meeting grid' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Edit saved plan' })).not.toBeInTheDocument()
})

it('keeps a timetable preview free of editor forms and saved-plan duplication', () => {
  show('alternatives')
  expect(screen.getByRole('button', { name: /^Variant 1/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('region', { name: 'Weekly meeting grid' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Draft preferences' })).not.toBeInTheDocument()
  expect(
    screen.queryByRole('textbox', { name: 'Your comment on this draft' }),
  ).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Check draft' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Edit saved plan' })).not.toBeInTheDocument()
})
