import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import type {
  BuildTimetableResponse,
  PreferencesRequest,
  SectionRead,
  TimetableRead,
} from '@/api/generated'
import { TimetableAlternatives } from '@/features/schedule/TimetableAlternatives'
import { LiveScheduleView } from '@/features/schedule/LiveScheduleView'

const FIRST: SectionRead = {
  id: 'INF271-01N',
  course_code: 'INF271',
  kind: 'N',
  number: '01',
  instructor: 'Test Teacher A',
  free_seats: 5,
  capacity: 20,
  enrolled: 15,
  slots: [{ weekday: 'monday', start: '09:15:00', end: '10:35:00', room: 'C-201' }],
}
const SECOND: SectionRead = {
  ...FIRST,
  id: 'INF271-02N',
  number: '02',
  instructor: 'Test Teacher B',
  slots: [{ weekday: 'tuesday', start: '14:10:00', end: '15:00:00', room: 'D-100' }],
}
const VARIANT_ONE: TimetableRead = { sections: [FIRST], score: 2, scores: [] }
const RESULT: BuildTimetableResponse = {
  found: true,
  combinations_examined: 2,
  timetables: [VARIANT_ONE, { sections: [SECOND], score: 1, scores: [] }],
}
it('shows a weekly preview immediately, switches variants without saving, and applies that exact variant with preferences', async () => {
  const user = userEvent.setup()
  const onApply = vi.fn()
  const preferences: PreferencesRequest = { preferred_free_days: ['friday'] }
  const view = render(
    <TimetableAlternatives calendar result={RESULT} onApply={onApply} preferences={preferences} />,
  )
  const grid = screen.getByRole('region', { name: 'Weekly meeting grid' })
  expect(within(grid).getByText('Test Teacher A')).toBeInTheDocument()
  expect(within(grid).getByText('09:15–10:35')).toBeInTheDocument()
  expect(within(grid).getByText('C-201')).toBeInTheDocument()
  expect(within(grid).getByRole('heading', { name: 'Friday' })).toBeInTheDocument()
  expect(within(grid).getByRole('list', { name: 'Friday grid meetings' })).toBeEmptyDOMElement()
  await user.click(screen.getByRole('button', { name: 'Variant 2' }))
  expect(screen.getByRole('button', { name: 'Variant 2' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(grid).getByText('Test Teacher B')).toBeInTheDocument()
  expect(within(grid).queryByText('Test Teacher A')).not.toBeInTheDocument()
  expect(onApply).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Apply variant 2' }))
  expect(onApply).toHaveBeenCalledWith(RESULT.timetables?.[1], preferences)
  view.rerender(
    <TimetableAlternatives
      calendar
      result={{ ...RESULT, timetables: [VARIANT_ONE] }}
      onApply={onApply}
    />,
  )
  expect(screen.getByRole('button', { name: 'Variant 1' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('Test Teacher A')).toBeInTheDocument()
})
it('keeps preview browsing available while saving but disables Apply', async () => {
  const user = userEvent.setup()
  const onApply = vi.fn()
  render(<TimetableAlternatives calendar result={RESULT} onApply={onApply} busy />)
  await user.click(screen.getByRole('button', { name: 'Variant 2' }))
  expect(screen.getByRole('button', { name: 'Apply variant 2' })).toBeDisabled()
  expect(onApply).not.toHaveBeenCalled()
})
it('provides a list view and retains sections without times or teachers in the table view', async () => {
  const user = userEvent.setup()
  render(
    <LiveScheduleView
      sections={[
        {
          ...FIRST,
          instructor: null,
          slots: [{ weekday: 'monday', start: '09:15:00', end: '10:35:00', room: null }],
        },
        { ...SECOND, slots: [] },
      ]}
      language="ru"
    />,
  )
  expect(screen.getByRole('button', { name: 'Таблица' })).toHaveAttribute('aria-pressed', 'true')
  const grid = screen.getByRole('region', { name: 'Weekly meeting grid' })
  expect(grid).toHaveAttribute('tabindex', '0')
  expect(within(grid).getByRole('heading', { name: 'Пятница' })).toBeInTheDocument()
  expect(within(grid).getByText('Аудитория не указана')).toBeInTheDocument()
  expect(within(grid).getByText('Не указан')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Секции без времени занятий' })).toHaveTextContent(
    'INF271-02N',
  )
  await user.click(screen.getByRole('button', { name: 'Список' }))
  expect(screen.queryByRole('region', { name: 'Weekly meeting grid' })).not.toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Monday' })).toHaveTextContent('09:15–10:35')
  expect(screen.getByRole('region', { name: 'Time not announced' })).toHaveTextContent('INF271-02N')
})
it('explains when there are no announced times instead of hiding selected sections', () => {
  render(<LiveScheduleView sections={[{ ...FIRST, slots: [] }]} />)
  expect(screen.getByText('Meeting times have not been announced yet.')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Time not announced' })).toHaveTextContent('INF271-01N')
})
