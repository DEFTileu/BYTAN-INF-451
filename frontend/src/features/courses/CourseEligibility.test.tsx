import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CourseListItemRead, EligibilityRead } from '@/api/generated'
import { CourseList } from '@/features/courses/CourseList'
import { CoursesPage } from '@/pages/CoursesPage'

const { checkEligibility, listCourses, getCourse } = vi.hoisted(() => ({
  checkEligibility: vi.fn(),
  listCourses: vi.fn(),
  getCourse: vi.fn(),
}))
vi.mock('@/api/generated', () => ({ checkEligibility, listCourses, getCourse }))

const COURSES: CourseListItemRead[] = [
  { code: 'INF271', title: 'Databases', credits: 6, kind: 'mandatory', sections: [] },
  { code: 'INF361', title: 'Software Engineering', credits: 5, kind: 'mandatory', sections: [] },
]

function success(data: EligibilityRead) {
  return { data, response: { ok: true, status: 200 } }
}

function failure(status: number) {
  return {
    error: { error: { code: 'data_unavailable', message: 'Student progress is unavailable.' } },
    response: { ok: false, status },
  }
}

function renderCatalog(courses = COURSES) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CourseList
          courses={courses}
          isLoading={false}
          error={null}
          search=""
          onRetry={vi.fn()}
          onClearSearch={vi.fn()}
          showEligibility
        />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return client
}

beforeEach(() => {
  checkEligibility.mockReset()
  listCourses.mockReset()
  getCourse.mockReset()
  getCourse.mockResolvedValue({
    data: { code: 'INF271', title: 'Databases' },
    response: { ok: true, status: 200 },
  })
})

describe('catalog eligibility (BYTAN-21)', () => {
  it('enables eligibility on the catalog route and preserves the URL search filter', async () => {
    listCourses.mockResolvedValue({
      data: { items: COURSES.slice(0, 1), total: 1, limit: 100, offset: 0 },
      response: { ok: true, status: 200 },
    })
    checkEligibility.mockResolvedValue(success({ course_code: 'INF271', eligible: true }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/courses?search=Databases']}>
          <CoursesPage />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('Eligible')).toBeInTheDocument()
    expect(screen.getByText(/Eligibility uses the demo student/)).toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toHaveValue('Databases')
    expect(listCourses).toHaveBeenCalledWith({
      query: { search: 'Databases', department: undefined, limit: 100 },
    })
    expect(checkEligibility).toHaveBeenCalledTimes(1)
  })

  it('checks every visible course independently and renders server verdicts and prerequisite names', async () => {
    checkEligibility.mockImplementation(({ path }: { path: { course_code: string } }) =>
      Promise.resolve(
        success({
          course_code: path.course_code,
          eligible: path.course_code === 'INF271',
          reasons:
            path.course_code === 'INF361'
              ? [
                  {
                    code: 'missing_prerequisite',
                    blocking: true,
                    courses: ['INF271'],
                    message: 'Locked: you have not passed INF271 (Databases).',
                  },
                ]
              : [],
        }),
      ),
    )
    renderCatalog()

    const eligible = screen.getByRole('region', { name: 'Eligibility for INF271' })
    const locked = screen.getByRole('region', { name: 'Eligibility for INF361' })
    expect(await within(eligible).findByText('Eligible')).toBeInTheDocument()
    expect(await within(locked).findByText('Locked')).toBeInTheDocument()
    expect(within(locked).getByText(/not passed INF271 \(Databases\)/)).toBeInTheDocument()
    expect(checkEligibility).toHaveBeenCalledTimes(2)
    for (const course of COURSES) {
      expect(checkEligibility).toHaveBeenCalledWith({
        path: { course_code: course.code },
        signal: expect.any(AbortSignal),
      })
    }
  })

  it('has a pending state with no invented verdict', () => {
    checkEligibility.mockReturnValue(new Promise(() => {}))
    renderCatalog(COURSES.slice(0, 1))

    expect(screen.getByLabelText('Checking eligibility for INF271')).toHaveAttribute(
      'aria-busy',
      'true',
    )
    expect(screen.queryByText('Eligible')).not.toBeInTheDocument()
    expect(screen.queryByText('Locked')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Checking eligibility for INF271')
  })

  it('keeps failures independent and retries a transient error', async () => {
    checkEligibility.mockImplementation(({ path }: { path: { course_code: string } }) =>
      Promise.resolve(
        path.course_code === 'INF271'
          ? failure(503)
          : success({ course_code: path.course_code, eligible: true }),
      ),
    )
    renderCatalog()
    const failed = screen.getByRole('region', { name: 'Eligibility for INF271' })
    const unaffected = screen.getByRole('region', { name: 'Eligibility for INF361' })

    expect(await within(failed).findByText('Eligibility unavailable')).toBeInTheDocument()
    expect(await within(unaffected).findByText('Eligible')).toBeInTheDocument()
    expect(within(failed).queryByText('Eligible')).not.toBeInTheDocument()
    expect(within(failed).queryByText('Locked')).not.toBeInTheDocument()
    checkEligibility.mockResolvedValue(success({ course_code: 'INF271', eligible: false }))
    await userEvent.click(
      within(failed).getByRole('button', { name: 'Retry eligibility for INF271' }),
    )
    expect(await within(failed).findByText('Locked')).toBeInTheDocument()
    expect(checkEligibility).toHaveBeenCalledTimes(3)
  })

  it('explains a permanent error without an ineffective retry control', async () => {
    checkEligibility.mockResolvedValue(failure(404))
    renderCatalog(COURSES.slice(0, 1))

    expect(await screen.findByText('Student progress is unavailable.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Retry eligibility/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Eligible')).not.toBeInTheDocument()
  })

  it('invalidates by eligibility prefix and hides an old verdict when rechecking fails', async () => {
    checkEligibility.mockResolvedValue(success({ course_code: 'INF271', eligible: true }))
    const client = renderCatalog(COURSES.slice(0, 1))
    expect(await screen.findByText('Eligible')).toBeInTheDocument()

    checkEligibility.mockResolvedValue(failure(503))
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['eligibility'] })
    })
    expect(await screen.findByText('Eligibility unavailable')).toBeInTheDocument()
    expect(screen.queryByText('Eligible')).not.toBeInTheDocument()
    expect(screen.queryByText('Locked')).not.toBeInTheDocument()
    expect(checkEligibility).toHaveBeenCalledTimes(2)
  })
})
