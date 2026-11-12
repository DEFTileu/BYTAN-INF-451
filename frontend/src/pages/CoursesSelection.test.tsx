import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  CourseListItemRead,
  RecommendationRead,
  RecommendationResponse,
  SelectionEligibilityResponse,
  SelectionCreditSummaryRead,
} from '@/api/generated'
import { CoursesPage } from '@/pages/CoursesPage'

const { listCourses, checkEligibilityForSelection, checkEligibility, recommendCourses, getCourse } =
  vi.hoisted(() => ({
    listCourses: vi.fn(),
    checkEligibilityForSelection: vi.fn(),
    checkEligibility: vi.fn(),
    recommendCourses: vi.fn(),
    getCourse: vi.fn(),
  }))
vi.mock('@/api/generated', () => ({
  listCourses,
  checkEligibilityForSelection,
  checkEligibility,
  recommendCourses,
  getCourse,
}))
const COURSES: CourseListItemRead[] = ['INF451', 'INF271'].map((code) => ({
  code,
  title: code === 'INF451' ? 'Project Management' : 'Databases',
  credits: 6,
  kind: 'mandatory',
  sections: [],
}))
const SUMMARY: SelectionCreditSummaryRead = {
  selected_credits: 21,
  credit_limit: 21,
  limit_known: true,
  exceeded_by: 0,
  limit_exceeded: false,
  complete: true,
  unknown_course_codes: [],
  reasons: [],
}
const response = (summary: Partial<SelectionCreditSummaryRead> = {}) => ({
  data: {
    credit_summary: { ...SUMMARY, ...summary },
    results: [
      {
        course_code: 'INF451',
        eligible: false,
        reasons: [{ code: 'missing_prerequisite', message: 'Take INF151 first.', blocking: true }],
      },
    ],
  } satisfies SelectionEligibilityResponse,
  response: { ok: true, status: 200 },
})
const recommended = (items: RecommendationRead[], extra: Partial<RecommendationResponse> = {}) => ({
  data: {
    complete: true,
    items,
    missing_data: [],
    credit_budget: { applied: false, remaining_credits: null },
    ...extra,
  } satisfies RecommendationResponse,
  response: { ok: true, status: 200 },
})
const catalog = (items = COURSES) => ({
  data: { items, total: items.length, offset: 0, limit: 100 },
  response: { ok: true, status: 200 },
})
async function setup() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <CoursesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByRole('button', { name: 'Add INF451 to selection' })
  return userEvent.setup()
}
const panel = () => within(screen.getByRole('region', { name: /Your selection/ }))
const add = (user: ReturnType<typeof userEvent.setup>, code = 'INF451') =>
  user.click(screen.getByRole('button', { name: `Add ${code} to selection` }))

beforeEach(() => {
  vi.resetAllMocks()
  checkEligibility.mockResolvedValue({
    data: { course_code: 'INF451', eligible: false, reasons: [] },
    response: { ok: true, status: 200 },
  })
  listCourses.mockResolvedValue(catalog())
  checkEligibilityForSelection.mockResolvedValue(response())
  recommendCourses.mockResolvedValue(recommended([]))
})

describe('tentative catalog selection', () => {
  it('shows the total but never a verdict when the credit limit is unknown', async () => {
    checkEligibilityForSelection.mockResolvedValue(
      response({
        credit_limit: null,
        limit_known: false,
        selected_credits: 6,
        reasons: [
          {
            code: 'data_unavailable',
            message: 'Your semester credit limit is not known, so the total cannot be checked.',
            blocking: false,
          },
        ],
      }),
    )
    const user = await setup()
    await add(user)
    await screen.findByText('Semester credit limit unknown')
    expect(screen.getByText('Selected credits: 6 · Semester limit: not known')).toBeInTheDocument()
    expect(screen.queryByText('Within semester credit limit')).not.toBeInTheDocument()
    expect(screen.queryByText('Semester credit limit exceeded')).not.toBeInTheDocument()
  })

  it('starts empty without checking and says the total is advisory', async () => {
    await setup()
    expect(screen.getByText(/No courses selected/)).toBeInTheDocument()
    expect(screen.getByText(/credit total is advisory/)).toBeInTheDocument()
    expect(checkEligibilityForSelection).not.toHaveBeenCalled()
  })

  it('renders server equality as safe for credits even with an ineligible course, without calculating from card credits', async () => {
    const user = await setup()
    await add(user)
    await screen.findByText('Within semester credit limit')
    expect(screen.getByText('Selected credits: 21 · Semester limit: 21')).toBeInTheDocument()
    expect(checkEligibilityForSelection).toHaveBeenCalledWith({
      body: { course_codes: ['INF451'] },
    })
    expect(screen.getByText(/does not confirm course eligibility/)).toBeInTheDocument()
    await panel().getByRole('button', { name: 'Remove INF451 from selection' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByText(/No courses selected/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Your selection (0)' })).toHaveFocus()
  })

  it('renders over-limit server warning, totals and explanations', async () => {
    checkEligibilityForSelection.mockResolvedValue(
      response({
        selected_credits: 27,
        exceeded_by: 6,
        limit_exceeded: true,
        reasons: [
          { code: 'credit_limit_exceeded', message: 'Server credit warning.', blocking: false },
        ],
      }),
    )
    const user = await setup()
    await add(user)
    expect(await screen.findByRole('alert')).toHaveTextContent('Semester credit limit exceeded')
    expect(screen.getByText(/Over the limit by 6 credits/)).toBeInTheDocument()
    expect(screen.getByText('Server credit warning.')).toBeInTheDocument()
    expect(screen.queryByText('Satisfied')).not.toBeInTheDocument()
  })

  it('never calls an incomplete total within limit', async () => {
    checkEligibilityForSelection.mockResolvedValue(
      response({ complete: false, unknown_course_codes: ['INF451'], selected_credits: 0 }),
    )
    const user = await setup()
    await add(user)
    await screen.findByText('Credit total incomplete')
    expect(screen.getByText(/Unknown courses: INF451/)).toBeInTheDocument()
    expect(screen.queryByText('Within semester credit limit')).not.toBeInTheDocument()
  })

  it('preserves selection across search failures, and can remove hidden courses', async () => {
    const user = await setup()
    await add(user)
    await screen.findByText('Within semester credit limit')
    listCourses.mockResolvedValue({
      error: { error: { code: 'data_unavailable', message: 'Catalog unavailable.' } },
      response: { ok: false, status: 503 },
    })
    await user.type(screen.getByRole('searchbox'), 'zzz')
    await screen.findByText('Could not load the course catalog')
    expect(panel().getByText('INF451 · Project Management')).toBeInTheDocument()
    await user.click(panel().getByRole('button', { name: 'Remove INF451 from selection' }))
    expect(screen.getByText(/No courses selected/)).toBeInTheDocument()
  })

  it('retains selected state when search clears and clear selection resets without a request', async () => {
    const user = await setup()
    await add(user)
    await screen.findByText('Within semester credit limit')
    listCourses.mockResolvedValue(catalog([]))
    await user.type(screen.getByRole('searchbox'), 'x')
    await screen.findByRole('button', { name: 'Clear search' })
    listCourses.mockResolvedValue(catalog())
    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    await screen.findByText('Selected')
    await add(user, 'INF271')
    await waitFor(() =>
      expect(checkEligibilityForSelection).toHaveBeenLastCalledWith({
        body: { course_codes: ['INF451', 'INF271'] },
      }),
    )
    await user.click(screen.getByRole('button', { name: 'Clear selection' }))
    expect(screen.getByText(/No courses selected/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Your selection (0)' })).toHaveFocus()
    expect(screen.queryByText('Within semester credit limit')).not.toBeInTheDocument()
  })

  it('hides prior success during refetch, exposes failure and retries without losing selection', async () => {
    const user = await setup()
    await add(user)
    await screen.findByText('Within semester credit limit')
    checkEligibilityForSelection.mockResolvedValueOnce({
      error: { error: { code: 'data_unavailable', message: 'Assessment unavailable.' } },
      response: { ok: false, status: 503 },
    })
    await add(user, 'INF271')
    await screen.findByText('Could not check the credit limit')
    expect(screen.queryByText('Within semester credit limit')).not.toBeInTheDocument()
    let resolve: (value: ReturnType<typeof response>) => void = () => {
      throw new Error('No pending request')
    }
    checkEligibilityForSelection.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done
        }),
    )
    await user.click(panel().getByRole('button', { name: 'Try again' }))
    await screen.findByText('Checking selected credits…')
    expect(screen.queryByText('Within semester credit limit')).not.toBeInTheDocument()
    await act(async () => resolve(response()))
    await screen.findByText('Within semester credit limit')
    expect(panel().getByText('INF271 · Databases')).toBeInTheDocument()
  })

  it('ignores a late response for an old selection and focuses the next remove control', async () => {
    let resolve: (value: ReturnType<typeof response>) => void = () => {
      throw new Error('No pending request')
    }
    checkEligibilityForSelection.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done
        }),
    )
    const user = await setup()
    await add(user)
    await screen.findByText('Checking selected credits…')
    await add(user, 'INF271')
    await screen.findByText('Within semester credit limit')
    await act(async () => resolve(response({ limit_exceeded: true, exceeded_by: 99 })))
    expect(screen.queryByText('Semester credit limit exceeded')).not.toBeInTheDocument()
    await user.click(panel().getByRole('button', { name: 'Remove INF451 from selection' }))
    expect(panel().getByRole('button', { name: 'Remove INF271 from selection' })).toHaveFocus()
    await screen.findByText('Within semester credit limit')
  })
})
