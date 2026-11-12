import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import type { BuildTimetableResponse } from '@/api/generated'
import { NoTimetableCause } from '@/features/schedule/NoTimetableCause'

const BASE: BuildTimetableResponse = { found: false, combinations_examined: 0 }
const PAIR = {
  first_course: 'INF271',
  second_course: 'MAT101',
  first_section_id: 'INF271-01N',
  second_section_id: 'MAT101-01N',
  explanation: 'Every option clashes.',
}

it('names a blocking pair and offers to change the courses', async () => {
  const onChangeCourses = vi.fn()
  render(
    <NoTimetableCause
      result={{ ...BASE, blocking_pairs: [PAIR] }}
      onChangeCourses={onChangeCourses}
      onChangePreferences={() => {}}
    />,
  )
  expect(screen.getByText('INF271 and MAT101 always overlap')).toBeInTheDocument()
  expect(screen.getByText('INF271-01N / MAT101-01N: Every option clashes.')).toBeInTheDocument()
  expect(screen.getByText('Drop or swap one of them, then build again.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Change preferences' })).not.toBeInTheDocument()
  await userEvent.setup().click(screen.getByRole('button', { name: 'Change courses' }))
  expect(onChangeCourses).toHaveBeenCalledOnce()
})

it('names the smallest set of courses that cannot be scheduled together', () => {
  render(
    <NoTimetableCause
      result={{
        ...BASE,
        blocking_course_sets: [
          { courses: ['INF271', 'MAT101', 'PHY201'], explanation: 'No three fit.' },
        ],
      }}
      onChangeCourses={() => {}}
    />,
  )
  expect(
    screen.getByText('These courses cannot be scheduled together: INF271, MAT101, PHY201'),
  ).toBeInTheDocument()
  expect(screen.getByText('No three fit.')).toBeInTheDocument()
  expect(
    screen.getByText('Drop or swap one of these courses, then build again.'),
  ).toBeInTheDocument()
})

it('lists an unavailable course, then the conflicts among the others', () => {
  render(
    <NoTimetableCause
      result={{ ...BASE, unavailable_courses: ['CSS999'], blocking_pairs: [PAIR] }}
      onChangeCourses={() => {}}
    />,
  )
  const text = document.body.textContent ?? ''
  expect(text.indexOf('Unavailable courses: CSS999')).toBeGreaterThanOrEqual(0)
  expect(text.indexOf('Among the other courses:')).toBeGreaterThan(text.indexOf('CSS999'))
  expect(text.indexOf('INF271 and MAT101 always overlap')).toBeGreaterThan(
    text.indexOf('Among the other courses:'),
  )
})

it('says required free days may be the cause and offers to change preferences too', () => {
  render(
    <NoTimetableCause
      result={{ ...BASE, unavailable_courses: ['CSS999'] }}
      preferences={{ required_free_days: ['wednesday'] }}
      onChangeCourses={() => {}}
      onChangePreferences={() => {}}
    />,
  )
  expect(screen.getByText('Required free days can remove sections: Wednesday')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Change courses' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Change preferences' })).toBeInTheDocument()
})

it('does not claim impossibility when the search was cut short; points to preferences', () => {
  render(
    <NoTimetableCause
      result={{ ...BASE, search_limit_reached: true, search_complete: false }}
      onChangeCourses={() => {}}
      onChangePreferences={() => {}}
    />,
  )
  expect(screen.getByText('No variant found within this search')).toBeInTheDocument()
  expect(screen.queryByText(/always overlap/)).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Change preferences' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Change courses' })).not.toBeInTheDocument()
})

it('disables the actions with visible text while the assistant is busy', () => {
  render(
    <NoTimetableCause
      result={{ ...BASE, blocking_pairs: [PAIR] }}
      chatBusy
      onChangeCourses={() => {}}
    />,
  )
  expect(screen.getByRole('button', { name: 'Change courses' })).toBeDisabled()
  expect(screen.getByText('Available when the assistant finishes.')).toBeInTheDocument()
})

it('localizes the lead sentence and keeps the backend explanation as secondary text', () => {
  render(<NoTimetableCause result={{ ...BASE, blocking_pairs: [PAIR] }} language="ru" />)
  expect(screen.getByText('INF271 и MAT101 всегда пересекаются')).toBeInTheDocument()
  expect(screen.getByText('INF271-01N / MAT101-01N')).toBeInTheDocument()
})

it('does not repeat a blocking pair as a two-course set', () => {
  render(
    <NoTimetableCause
      result={{
        ...BASE,
        blocking_pairs: [PAIR],
        blocking_course_sets: [{ courses: ['INF271', 'MAT101'], explanation: 'Pair as set.' }],
      }}
    />,
  )
  expect(screen.getByText('INF271 and MAT101 always overlap')).toBeInTheDocument()
  expect(screen.queryByText(/cannot be scheduled together/)).not.toBeInTheDocument()
  expect(screen.queryByText('Pair as set.')).not.toBeInTheDocument()
})

it('words a one-course set as its own sections overlapping', () => {
  const result = {
    ...BASE,
    blocking_course_sets: [{ courses: ['INF271'], explanation: 'Own overlap.' }],
  }
  const { rerender } = render(<NoTimetableCause result={result} />)
  expect(
    screen.getByText('INF271 cannot be scheduled: its own sections overlap'),
  ).toBeInTheDocument()
  expect(screen.getByText('Drop or swap this course, then build again.')).toBeInTheDocument()
  rerender(<NoTimetableCause result={result} language="ru" />)
  expect(
    screen.getByText('INF271 нельзя поставить в расписание: его секции пересекаются'),
  ).toBeInTheDocument()
  rerender(<NoTimetableCause result={result} language="kk" />)
  expect(
    screen.getByText('INF271 кестеге қойылмайды: оның секциялары қабаттасады'),
  ).toBeInTheDocument()
})

it('shows at most three sets and counts the rest', () => {
  const sets = ['A', 'B', 'C', 'D', 'E'].map((code) => ({
    courses: [code, 'X1', 'Y2'],
    explanation: 'No three fit.',
  }))
  render(<NoTimetableCause result={{ ...BASE, blocking_course_sets: sets }} />)
  expect(screen.getAllByText(/These courses cannot be scheduled together/)).toHaveLength(3)
  expect(screen.getByText('and 2 more')).toBeInTheDocument()
})

it('shows the English backend explanation only in English', () => {
  const result = { ...BASE, blocking_pairs: [PAIR] }
  const { rerender } = render(<NoTimetableCause result={result} />)
  expect(screen.getByText(/Every option clashes/)).toBeInTheDocument()
  rerender(<NoTimetableCause result={result} language="kk" />)
  expect(screen.queryByText(/Every option clashes/)).not.toBeInTheDocument()
  expect(screen.getByText('INF271-01N / MAT101-01N')).toBeInTheDocument()
})

it('shows a self-overlapping course once, without a "course and itself" pair line', () => {
  render(
    <NoTimetableCause
      result={{
        ...BASE,
        blocking_pairs: [{ ...PAIR, first_course: 'INF271', second_course: 'INF271' }],
        blocking_course_sets: [{ courses: ['INF271'], explanation: 'Own overlap.' }],
      }}
    />,
  )
  expect(screen.queryByText(/INF271 and INF271/)).not.toBeInTheDocument()
  expect(
    screen.getByText('INF271 cannot be scheduled: its own sections overlap'),
  ).toBeInTheDocument()
  expect(screen.getByText('Drop or swap this course, then build again.')).toBeInTheDocument()
  expect(screen.queryByText('Drop or swap one of them, then build again.')).not.toBeInTheDocument()
})
