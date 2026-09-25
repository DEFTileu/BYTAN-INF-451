import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import type { CourseListItemRead, SectionRead } from '@/api/generated'
import { CourseList } from '@/features/courses/CourseList'

const COURSE: CourseListItemRead = {
  code: 'INF451',
  title: 'Project Management Information System',
  credits: 5,
  kind: 'mandatory',
  department: 'Computer Science',
  sections: [],
}

function section(overrides: Partial<SectionRead> & Pick<SectionRead, 'id' | 'kind' | 'number'>) {
  return {
    course_code: 'INF271',
    instructor: 'A. Serik',
    capacity: 60,
    enrolled: 41,
    free_seats: 19,
    slots: [],
    ...overrides,
  } satisfies SectionRead
}

/** Based on fixtures/synthetic INF271 (two lectures, two practices); 02P is made full for the test. */
const DATABASES: CourseListItemRead = {
  code: 'INF271',
  title: 'Databases',
  credits: 6,
  kind: 'mandatory',
  department: 'Computer Science',
  sections: [
    section({
      id: 'INF271-01N',
      kind: 'N',
      number: '01',
      slots: [
        { weekday: 'monday', start: '09:00:00', end: '10:50:00', room: 'C-201' },
        { weekday: 'wednesday', start: '09:00:00', end: '09:50:00', room: 'C-201' },
      ],
    }),
    section({
      id: 'INF271-02N',
      kind: 'N',
      number: '02',
      free_seats: 48,
      enrolled: 12,
      slots: [{ weekday: 'tuesday', start: '14:00:00', end: '15:50:00', room: 'C-201' }],
    }),
    section({
      id: 'INF271-01P',
      kind: 'P',
      number: '01',
      instructor: 'D. Kanat',
      capacity: 30,
      enrolled: 18,
      free_seats: 12,
      slots: [{ weekday: 'thursday', start: '09:00:00', end: '10:50:00', room: 'B-115' }],
    }),
    section({
      id: 'INF271-02P',
      kind: 'P',
      number: '02',
      instructor: 'D. Kanat',
      capacity: 30,
      enrolled: 30,
      free_seats: 0,
      slots: [{ weekday: 'friday', start: '11:00:00', end: '12:50:00', room: 'B-115' }],
    }),
  ],
}

/** The text a screen reader gets for an element: everything except `aria-hidden` subtrees. */
function spokenText(element: HTMLElement): string {
  const clone = element.cloneNode(true) as HTMLElement
  clone.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove())
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim()
}

function sectionRow(label: string): HTMLElement {
  const row = screen.getByText(label).closest('li')
  if (!row) throw new Error(`No section row for ${label}`)
  return row
}

function renderList(overrides: Partial<Parameters<typeof CourseList>[0]> = {}) {
  const props = {
    courses: [COURSE],
    isLoading: false,
    error: null as unknown,
    search: '',
    onRetry: vi.fn(),
    onClearSearch: vi.fn(),
    ...overrides,
  }
  render(<CourseList {...props} />)
  return props
}

describe('CourseList', () => {
  it('renders each course with its code, title and credits', () => {
    renderList()

    expect(screen.getByText('INF451')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Project Management Information System' }),
    ).toBeInTheDocument()
    expect(screen.getByText('5')).toBeInTheDocument()
  })

  it('labels a mandatory course in text, not only by colour', () => {
    renderList()

    expect(screen.getByText('Mandatory')).toBeInTheDocument()
  })

  it('shows a busy state while loading instead of an empty page', () => {
    renderList({ isLoading: true, courses: [] })

    expect(screen.getByLabelText('Loading courses')).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByText(/No course/)).not.toBeInTheDocument()
  })

  it('explains an empty catalog rather than showing "no data"', () => {
    renderList({ courses: [] })

    expect(screen.getByText(/No courses are listed for this semester yet/)).toBeInTheDocument()
    expect(screen.getByText(/imported from the SDU portal/)).toBeInTheDocument()
  })

  it('offers to clear the search when a search returns nothing', async () => {
    const props = renderList({ courses: [], search: 'zzz' })

    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }))

    expect(props.onClearSearch).toHaveBeenCalledOnce()
  })

  it('shows the server message and a retry control on a retryable error', async () => {
    const error = new ApiError(503, {
      error: { code: 'data_unavailable', message: 'The catalog is not loaded yet.' },
    })
    const props = renderList({ courses: [], error })

    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the course catalog')
    expect(screen.getByText('The catalog is not loaded yet.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(props.onRetry).toHaveBeenCalledOnce()
  })

  it('does not offer retry when retrying cannot help', () => {
    const error = new ApiError(404, { error: { code: 'not_found', message: 'No such course.' } })
    renderList({ courses: [], error })

    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  describe('sections on the card (BYTAN-15)', () => {
    it('Scenario 1: shows code, title, credits and every N and P section with weekday and time', () => {
      renderList({ courses: [COURSE, DATABASES] })

      const card = screen.getByRole('heading', { name: 'Databases' }).closest('li')
      if (!card) throw new Error('No card for Databases')
      const inCard = within(card)

      expect(inCard.getByText('INF271')).toBeInTheDocument()
      expect(inCard.getByText('6')).toBeInTheDocument()

      for (const label of ['01-N', '02-N', '01-P', '02-P']) {
        expect(inCard.getByText(label)).toBeInTheDocument()
      }
      expect(inCard.getByText('Mon 09:00–10:50 · C-201')).toBeInTheDocument()
      expect(inCard.getByText('Wed 09:00–09:50 · C-201')).toBeInTheDocument()
      expect(inCard.getByText('Tue 14:00–15:50 · C-201')).toBeInTheDocument()
      expect(inCard.getByText('Thu 09:00–10:50 · B-115')).toBeInTheDocument()
      expect(inCard.getByText('Fri 11:00–12:50 · B-115')).toBeInTheDocument()
      expect(inCard.getByText('19 of 60 free')).toBeInTheDocument()
      expect(inCard.getAllByText('A. Serik')).toHaveLength(2)
    })

    it('Scenario 2: lists a course with no sections, with a warning instead of hiding it', () => {
      renderList({ courses: [COURSE, DATABASES] })

      const card = screen
        .getByRole('heading', { name: 'Project Management Information System' })
        .closest('li')
      if (!card) throw new Error('No card for INF451')

      expect(within(card).getByText('No sections available')).toBeInTheDocument()
      expect(within(card).getByText(/cannot be placed in a timetable/)).toBeInTheDocument()
      expect(within(card).getByText('Warning:')).toBeInTheDocument()
      expect(within(card).queryByRole('heading', { name: 'Lecture' })).not.toBeInTheDocument()
    })

    it('does not make the per-card warning a live region', () => {
      renderList({ courses: [COURSE, DATABASES] })

      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('marks a section with no free seats as Full in words, not only colour', () => {
      renderList({ courses: [DATABASES] })

      const full = sectionRow('02-P')
      expect(within(full).getByText('Full')).toBeInTheDocument()
      expect(within(full).getByText('0 of 30 free')).toBeInTheDocument()
      // Times still show: the student may wait for a seat.
      expect(within(full).getByText('Fri 11:00–12:50 · B-115')).toBeInTheDocument()
      expect(within(sectionRow('01-P')).queryByText('Full')).not.toBeInTheDocument()
    })

    it('says "Seats not announced" instead of Full when a section has no seat data', () => {
      const course: CourseListItemRead = {
        ...DATABASES,
        sections: [
          section({
            id: 'X-01N',
            kind: 'N',
            number: '01',
            capacity: 0,
            enrolled: 0,
            free_seats: 0,
          }),
        ],
      }
      renderList({ courses: [course] })

      const row = sectionRow('01-N')
      expect(within(row).getByText('Seats not announced')).toBeInTheDocument()
      expect(within(row).queryByText('Full')).not.toBeInTheDocument()
      expect(within(row).queryByText('0 of 0 free')).not.toBeInTheDocument()
    })

    it('says "Time not announced" for a section without slots, and still shows its seats', () => {
      const course: CourseListItemRead = {
        ...DATABASES,
        sections: [section({ id: 'X-01N', kind: 'N', number: '01', slots: [] })],
      }
      renderList({ courses: [course] })

      const row = sectionRow('01-N')
      expect(within(row).getByText('Time not announced')).toBeInTheDocument()
      expect(within(row).getByText('19 of 60 free')).toBeInTheDocument()
      expect(screen.getByText('No practice section listed')).toBeInTheDocument()
    })

    it('groups lectures under "Lecture" before practices under "Practice"', () => {
      const course: CourseListItemRead = {
        ...DATABASES,
        sections: [
          section({ id: 'X-01P', kind: 'P', number: '01' }),
          section({ id: 'X-01N', kind: 'N', number: '01' }),
        ],
      }
      renderList({ courses: [course] })

      const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
      expect(headings).toEqual(['Lecture', 'Practice'])

      const lectureGroup = screen.getByRole('heading', { name: 'Lecture' }).parentElement
      const practiceGroup = screen.getByRole('heading', { name: 'Practice' }).parentElement
      if (!lectureGroup || !practiceGroup) throw new Error('Missing group')
      expect(within(lectureGroup).getByText('01-N')).toBeInTheDocument()
      expect(within(lectureGroup).queryByText('01-P')).not.toBeInTheDocument()
      expect(within(practiceGroup).getByText('01-P')).toBeInTheDocument()
    })

    it('uses h2 for the course title so headings do not skip a level', () => {
      renderList({ courses: [DATABASES] })

      expect(screen.getByRole('heading', { level: 2, name: 'Databases' })).toBeInTheDocument()
    })

    it('reads one section to a screen reader as a sentence', () => {
      renderList({ courses: [DATABASES] })

      expect(spokenText(sectionRow('01-N'))).toBe(
        'Lecture section 01-N. Monday 09:00 to 10:50, room C-201. ' +
          'Wednesday 09:00 to 09:50, room C-201. Instructor A. Serik. 19 of 60 seats free.',
      )
      expect(spokenText(sectionRow('02-P'))).toBe(
        'Practice section 02-P. Friday 11:00 to 12:50, room B-115. ' +
          'Instructor D. Kanat. Full. 0 of 30 seats free.',
      )
    })
  })
})
