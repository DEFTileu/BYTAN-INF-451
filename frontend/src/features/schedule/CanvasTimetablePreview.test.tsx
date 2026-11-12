import { downloadScheduleImage } from '@/features/schedule/downloadScheduleImage'
vi.mock('@/features/schedule/downloadScheduleImage', () => ({
  downloadScheduleImage: vi.fn().mockResolvedValue(undefined),
}))
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import type { BuildTimetableResponse, SectionRead, TimetableRead } from '@/api/generated'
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
it('shows a weekly preview immediately, switches variants without saving, and downloads that exact variant without saving', async () => {
  const user = userEvent.setup()
  const onApply = vi.fn()
  const view = render(<TimetableAlternatives calendar result={RESULT} onApply={onApply} />)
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
  await user.click(screen.getByRole('button', { name: 'Download timetable' }))
  expect(downloadScheduleImage).toHaveBeenCalledWith(
    [SECOND],
    expect.any(Array),
    expect.any(String),
  )
  expect(onApply).not.toHaveBeenCalled()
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
it('prevents duplicate downloads and keeps browsing available during export', async () => {
  const user = userEvent.setup()
  let finish: (() => void) | undefined
  vi.mocked(downloadScheduleImage).mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve
      }),
  )
  const onApply = vi.fn()
  render(<TimetableAlternatives calendar result={RESULT} onApply={onApply} />)
  await user.click(screen.getByRole('button', { name: 'Download timetable' }))
  expect(screen.getByRole('button', { name: 'Preparing image…' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Variant 2' }))
  expect(screen.getByText('Test Teacher B')).toBeInTheDocument()
  expect(onApply).not.toHaveBeenCalled()
  await act(async () => finish?.())
  expect(screen.getByRole('button', { name: 'Download timetable' })).toBeEnabled()
})
it('reports download failure without saving the selected preview', async () => {
  const user = userEvent.setup()
  const onApply = vi.fn()
  vi.mocked(downloadScheduleImage).mockRejectedValueOnce(new Error('Export failed'))
  render(<TimetableAlternatives calendar result={RESULT} onApply={onApply} />)
  await user.click(screen.getByRole('button', { name: 'Variant 2' }))
  await user.click(screen.getByRole('button', { name: 'Download timetable' }))
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(screen.getByText('Test Teacher B')).toBeInTheDocument()
  expect(onApply).not.toHaveBeenCalled()
})
it('shows only the table and retains sections without times or teachers', async () => {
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
  expect(screen.queryByRole('button', { name: 'Список' })).not.toBeInTheDocument()
  expect(screen.getByText('08:30–09:20')).toBeInTheDocument()
  expect(screen.getByText('18:30–19:20')).toBeInTheDocument()
  const grid = screen.getByRole('region', { name: 'Weekly meeting grid' })
  expect(grid).toHaveAttribute('tabindex', '0')
  expect(within(grid).getByRole('heading', { name: 'Пятница' })).toBeInTheDocument()
  expect(within(grid).getByText('Аудитория не указана')).toBeInTheDocument()
  expect(within(grid).getByText('Не указан')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Секции без времени занятий' })).toHaveTextContent(
    'INF271 · N-02',
  )
})
it('explains when there are no announced times instead of hiding selected sections', () => {
  render(<LiveScheduleView sections={[{ ...FIRST, slots: [] }]} />)
  expect(screen.getByText('Meeting times have not been announced yet.')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Time not announced' })).toHaveTextContent(
    'INF271 · N-01',
  )
})
