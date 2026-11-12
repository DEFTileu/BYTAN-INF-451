import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  CourseListItemRead,
  RecommendationResponse,
  SelectionCreditSummaryRead,
} from '@/api/generated'
import { CoursesPage } from '@/pages/CoursesPage'

const api = vi.hoisted(() => ({
  listCourses: vi.fn(),
  checkEligibility: vi.fn(),
  checkEligibilityForSelection: vi.fn(),
  recommendCourses: vi.fn(),
  getCourse: vi.fn(),
}))
vi.mock('@/api/generated', () => api)

const TITLES: Record<string, string> = { INF451: 'Project Management', INF271: 'Databases' }
const COURSES: CourseListItemRead[] = Object.entries(TITLES).map(([code, title]) => ({
  code,
  title,
  credits: 6,
  kind: 'mandatory',
  sections: [],
}))

const ok = <T,>(data: T) => ({ data, response: { ok: true, status: 200 } })

const RANKED: RecommendationResponse = {
  complete: true,
  items: [
    {
      course_code: 'INF451',
      eligible: true,
      reasons: ['In your study plan.'],
      score: 1,
      signals: [],
    },
    {
      course_code: 'INF271',
      eligible: true,
      reasons: ['Opens later courses.'],
      score: 0.5,
      signals: [],
    },
  ],
  missing_data: [],
  credit_budget: { applied: false, remaining_credits: null },
}

function summary(codes: string[]): SelectionCreditSummaryRead {
  return {
    selected_credits: codes.length * 6,
    credit_limit: 21,
    limit_known: true,
    exceeded_by: 0,
    limit_exceeded: false,
    complete: true,
    unknown_course_codes: [],
    reasons: [],
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  api.listCourses.mockResolvedValue(ok({ items: COURSES, total: 2, offset: 0, limit: 100 }))
  api.checkEligibility.mockResolvedValue(ok({ course_code: 'X', eligible: true, reasons: [] }))
  api.checkEligibilityForSelection.mockImplementation(
    ({ body }: { body: { course_codes: string[] } }) =>
      Promise.resolve(ok({ credit_summary: summary(body.course_codes), results: [] })),
  )
  api.recommendCourses.mockResolvedValue(ok(RANKED))
  api.getCourse.mockImplementation(({ path }: { path: { code: string } }) =>
    Promise.resolve(
      ok({ code: path.code, title: TITLES[path.code], credits: 6, kind: 'mandatory' }),
    ),
  )
})

function renderPage() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <CoursesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const block = () => within(screen.getByRole('region', { name: 'Recommended for you' }))
const selection = () => within(screen.getByRole('region', { name: /Your selection/ }))

/** The catalog card's button: the block and the selection panel label theirs the same way. */
function catalogButton(name: string) {
  const elsewhere = [
    screen.getByRole('region', { name: 'Recommended for you' }),
    screen.getByRole('region', { name: /Your selection/ }),
  ]
  const match = screen
    .getAllByRole('button', { name })
    .find((button) => !elsewhere.some((region) => region.contains(button)))
  if (!match) throw new Error(`No catalog button named ${name}`)
  return match
}

async function readyBlock() {
  const add = await block().findByRole('button', { name: 'Add INF451 to selection' })
  await waitFor(() => expect(add).toBeEnabled())
  await screen.findByRole('heading', { level: 2, name: 'Databases' })
}

describe('recommendations on the courses page (BYTAN-28)', () => {
  it('puts the block first, then the selection, then search and the catalog', async () => {
    renderPage()
    await readyBlock()

    const order = [
      screen.getByRole('heading', { level: 1, name: 'Course catalog' }),
      screen.getByRole('heading', { level: 2, name: 'Recommended for you' }),
      screen.getByRole('heading', { level: 2, name: /Your selection/ }),
      screen.getByLabelText('Search courses by code or title'),
      screen.getByRole('heading', { level: 2, name: 'Databases' }),
    ]
    order.forEach((node, index) => {
      const next = order[index + 1]
      if (next) expect(node.compareDocumentPosition(next)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    })
    expect(api.recommendCourses).toHaveBeenCalledWith(
      expect.objectContaining({ query: { limit: 5 } }),
    )
  })

  it('adds a recommended course to the selection and shows the credit total next to it', async () => {
    const user = userEvent.setup()
    renderPage()
    await readyBlock()

    await user.click(block().getByRole('button', { name: 'Add INF451 to selection' }))

    expect(selection().getByText(/INF451 · Project Management/)).toBeInTheDocument()
    expect(await screen.findByText('Selected credits: 6 · Semester limit: 21')).toBeInTheDocument()
    expect(api.checkEligibilityForSelection).toHaveBeenCalledWith({
      body: { course_codes: ['INF451'] },
    })
  })

  it('shares one selection between the block and the catalog', async () => {
    const user = userEvent.setup()
    renderPage()
    await readyBlock()

    await user.click(block().getByRole('button', { name: 'Add INF451 to selection' }))
    expect(block().getByText('Selected')).toBeVisible()
    expect(catalogButton('Remove INF451 from selection')).toHaveTextContent('Remove from selection')

    await user.click(catalogButton('Add INF271 to selection'))
    expect(block().getByRole('button', { name: 'Remove INF271 from selection' })).toBeVisible()
    expect(selection().getByText(/INF271 · Databases/)).toBeInTheDocument()

    await user.click(catalogButton('Remove INF451 from selection'))
    expect(block().getByRole('button', { name: 'Add INF451 to selection' })).toBeVisible()
    expect(selection().queryByText(/INF451 · Project Management/)).not.toBeInTheDocument()
  })

  it('sends the remaining credits only after the check settles and "Update ranking" is pressed', async () => {
    let settle: (value: unknown) => void = () => {}
    api.checkEligibilityForSelection.mockImplementationOnce(
      () => new Promise((resolve) => (settle = resolve)),
    )
    const user = userEvent.setup()
    renderPage()
    await readyBlock()

    await user.click(block().getByRole('button', { name: 'Add INF451 to selection' }))
    await waitFor(() => expect(api.checkEligibilityForSelection).toHaveBeenCalled())
    expect(block().queryByRole('button', { name: 'Update ranking' })).not.toBeInTheDocument()

    settle(ok({ credit_summary: summary(['INF451']), results: [] }))
    const update = await block().findByRole('button', { name: 'Update ranking' })
    expect(block().getByText('Selection changed. Rank for 15 remaining credits?')).toBeVisible()
    expect(api.recommendCourses).toHaveBeenCalledTimes(1)

    api.recommendCourses.mockResolvedValue(
      ok({ ...RANKED, credit_budget: { applied: true, remaining_credits: 15 } }),
    )
    await user.click(update)

    await waitFor(() =>
      expect(api.recommendCourses).toHaveBeenLastCalledWith(
        expect.objectContaining({ query: { limit: 5, remaining_credits: 15 } }),
      ),
    )
    expect(await block().findByText('Ranked for 15 remaining credits.')).toBeVisible()
    expect(block().queryByRole('button', { name: 'Update ranking' })).not.toBeInTheDocument()
  })

  it('offers to drop the budget after the selection is cleared', async () => {
    const user = userEvent.setup()
    renderPage()
    await readyBlock()
    await user.click(block().getByRole('button', { name: 'Add INF451 to selection' }))
    api.recommendCourses.mockResolvedValue(
      ok({ ...RANKED, credit_budget: { applied: true, remaining_credits: 15 } }),
    )
    await user.click(await block().findByRole('button', { name: 'Update ranking' }))
    expect(await block().findByText('Ranked for 15 remaining credits.')).toBeVisible()

    await user.click(selection().getByRole('button', { name: 'Clear selection' }))

    expect(
      await block().findByText('Selection changed. Rank without a credit budget?'),
    ).toBeVisible()
    await user.click(block().getByRole('button', { name: 'Update ranking' }))
    expect(await block().findByText('Credit budget not applied yet.')).toBeVisible()
    expect(block().queryByRole('button', { name: 'Update ranking' })).not.toBeInTheDocument()
  })

  it('keeps the catalog usable when the recommendations cannot be loaded', async () => {
    api.recommendCourses.mockResolvedValue({
      error: { error: { code: 'data_unavailable', message: 'Ranking is unavailable.' } },
      response: { ok: false, status: 503 },
    })
    const user = userEvent.setup()
    renderPage()

    expect(await block().findByText('Could not load recommendations')).toBeVisible()
    await screen.findByRole('heading', { level: 2, name: 'Databases' })
    await user.click(catalogButton('Add INF271 to selection'))
    expect(selection().getByText(/INF271 · Databases/)).toBeInTheDocument()
  })
})
