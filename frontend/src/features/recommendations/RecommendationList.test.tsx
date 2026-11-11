import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { RecommendationRead, RecommendationResponse } from '@/api/generated'
import {
  RecommendationList,
  type RecommendationListProps,
} from '@/features/recommendations/RecommendationList'

const { recommendCourses, getCourse } = vi.hoisted(() => ({
  recommendCourses: vi.fn(),
  getCourse: vi.fn(),
}))
vi.mock('@/api/generated', () => ({ recommendCourses, getCourse }))

const TITLES: Record<string, string> = {
  INF361: 'Software Engineering',
  INF271: 'Databases',
  INF451: 'Project Management',
}

function item(
  code: string,
  score: number,
  reasons: string[],
  extra: Partial<RecommendationRead> = {},
) {
  return { course_code: code, eligible: true, reasons, score, signals: [], ...extra }
}

function response(
  items: RecommendationRead[],
  extra: Partial<RecommendationResponse> = {},
): RecommendationResponse {
  return {
    complete: true,
    items,
    missing_data: [],
    credit_budget: { applied: false, remaining_credits: null },
    ...extra,
  }
}

function ok<T>(data: T) {
  return { data, response: { ok: true, status: 200 } }
}

function failure(status: number, message = 'Ranking is unavailable.') {
  return {
    error: { error: { code: 'data_unavailable', message } },
    response: { ok: false, status },
  }
}

const PLAN = item('INF451', 0.2, ['In your study plan.', 'Fits your remaining credits.'])
const CORE = item('INF361', 0.9, ['Mandatory for your program.'])
const LATER = item('INF271', 0.5, ['Opens later courses.'])
const RANKED = [PLAN, CORE, LATER]

function mockCourses() {
  getCourse.mockImplementation(({ path }: { path: { code: string } }) =>
    Promise.resolve(
      ok({ code: path.code, title: TITLES[path.code] ?? path.code, credits: 5, kind: 'mandatory' }),
    ),
  )
}

function renderList(overrides: Partial<RecommendationListProps> = {}) {
  const props: RecommendationListProps = {
    selectedCodes: new Set(),
    remainingCredits: undefined,
    onAdd: vi.fn(),
    onRemove: vi.fn(),
    ...overrides,
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = (next: RecommendationListProps) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/courses']}>
        <RecommendationList {...next} />
      </MemoryRouter>
    </QueryClientProvider>
  )
  const utils = render(view(props))
  return {
    props,
    rerenderWith: (next: Partial<RecommendationListProps>) =>
      utils.rerender(view({ ...props, ...next })),
  }
}

beforeEach(() => {
  recommendCourses.mockReset()
  getCourse.mockReset()
  mockCourses()
})

describe('recommended courses (BYTAN-28)', () => {
  it('shows a skeleton with a loading announcement while the ranking loads', () => {
    recommendCourses.mockReturnValue(new Promise(() => {}))
    renderList()

    expect(screen.getByText('Loading recommendations')).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('renders the rows in the API order, never re-sorted, and never shows a score', async () => {
    recommendCourses.mockResolvedValue(ok(response(RANKED)))
    renderList()

    const codes = await screen.findAllByText(/^INF\d{3}$/)
    expect(codes.map((code) => code.textContent)).toEqual(['INF451', 'INF361', 'INF271'])
    await waitFor(() =>
      expect(screen.getAllByRole('heading', { level: 3 }).map((row) => row.textContent)).toEqual([
        'Project Management',
        'Software Engineering',
        'Databases',
      ]),
    )
    expect(screen.getByText('Recommendation 1 of 3')).toBeInTheDocument()
    expect(screen.getByText('Recommendation 3 of 3')).toBeInTheDocument()
    expect(screen.queryByText(/0\.9|0\.5|0\.2/)).not.toBeInTheDocument()
  })

  it('shows every reason of every course, verbatim and always visible', async () => {
    recommendCourses.mockResolvedValue(ok(response(RANKED)))
    renderList()

    const first = await screen.findByRole('list', { name: 'Why INF451 is recommended' })
    expect(
      within(first)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['In your study plan.', 'Fits your remaining credits.'])
    expect(screen.getByText('Mandatory for your program.')).toBeVisible()
    expect(screen.getByText('Opens later courses.')).toBeVisible()
  })

  it('explains a locked course by its missing prerequisite code and title', async () => {
    recommendCourses.mockResolvedValue(
      ok(
        response([
          item('INF451', 0.1, ['Needs a prerequisite first.'], {
            eligible: false,
            eligibility: {
              course_code: 'INF451',
              eligible: false,
              complete: true,
              reasons: [
                {
                  code: 'missing_prerequisite',
                  courses: ['INF271'],
                  message: 'Pass the prerequisite first.',
                  blocking: true,
                },
              ],
            },
          }),
        ]),
      ),
    )
    renderList()

    expect(await screen.findByText('Locked')).toBeVisible()
    expect(screen.getByText('Needs a prerequisite first.')).toBeVisible()
    expect(screen.getByText('Pass the prerequisite first.')).toBeVisible()
    expect(await screen.findByRole('link', { name: 'INF271 — Databases' })).toBeVisible()
  })

  it('adds and removes through the callbacks and marks the selected row', async () => {
    recommendCourses.mockResolvedValue(ok(response(RANKED)))
    const user = userEvent.setup()
    const { props, rerenderWith } = renderList()

    const add = await screen.findByRole('button', { name: 'Add INF361 to selection' })
    await waitFor(() => expect(add).toBeEnabled())
    await user.click(add)
    expect(props.onAdd).toHaveBeenCalledWith(expect.objectContaining({ code: 'INF361' }))
    expect(screen.getByText('INF361 added to selection.')).toBeInTheDocument()

    rerenderWith({ selectedCodes: new Set(['INF361']) })
    expect(screen.getByText('Selected')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Remove INF361 from selection' }))
    expect(props.onRemove).toHaveBeenCalledWith('INF361')
    expect(screen.getByText('INF361 removed from selection.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Software Engineering' })).toBeVisible()
    expect(recommendCourses).toHaveBeenCalledTimes(1)
  })

  it('cannot add while the course lookup is loading or after it failed', async () => {
    recommendCourses.mockResolvedValue(ok(response([CORE])))
    getCourse.mockReturnValue(Promise.resolve(failure(500, 'Catalog unavailable.')))
    const user = userEvent.setup()
    const { props } = renderList()

    const add = await screen.findByRole('button', { name: 'Add INF361 to selection' })
    expect(await screen.findByText('Course details could not be loaded.')).toBeVisible()
    expect(add).toBeDisabled()
    await user.click(add)
    expect(props.onAdd).not.toHaveBeenCalled()

    mockCourses()
    await user.click(screen.getByRole('button', { name: 'Retry course details for INF361' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Add INF361 to selection' })).toBeEnabled(),
    )
    expect(screen.getByRole('heading', { name: 'Software Engineering' })).toBeVisible()
  })

  it('shows no retry for the course lookup when the failure is not retryable', async () => {
    recommendCourses.mockResolvedValue(ok(response([CORE])))
    getCourse.mockReturnValue(Promise.resolve(failure(404, 'No such course.')))
    renderList()

    expect(await screen.findByText('Course details could not be loaded.')).toBeVisible()
    expect(screen.getByText('Title unavailable')).toBeVisible()
    expect(screen.getByText('Credits unknown')).toBeVisible()
    expect(screen.queryByRole('button', { name: /Retry course details/ })).not.toBeInTheDocument()
  })

  it('says why the list is empty and where to go next', async () => {
    recommendCourses.mockResolvedValue(ok(response([])))
    renderList()

    expect(await screen.findByText('No course to recommend right now')).toBeVisible()
    expect(screen.getByText(/Browse the catalog below/)).toBeVisible()
  })

  it('offers Try again for a retryable error and refetches', async () => {
    recommendCourses.mockResolvedValueOnce(failure(503, 'Ranking is unavailable.'))
    recommendCourses.mockResolvedValueOnce(ok(response(RANKED)))
    const user = userEvent.setup()
    renderList()

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load recommendations')
    expect(screen.getByText('Ranking is unavailable.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Software Engineering' })).toBeVisible()
  })

  it('offers no retry for an error that retrying cannot fix', async () => {
    recommendCourses.mockResolvedValue(failure(403, 'Not allowed.'))
    renderList()

    expect(await screen.findByRole('alert')).toHaveTextContent('Not allowed.')
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('treats missing data as information, lists the gaps and links to the profile', async () => {
    recommendCourses.mockResolvedValue(
      ok(
        response([CORE], {
          complete: false,
          missing_data: [
            { field: 'earned_credits', message: 'Earned credits for INF361 are missing.' },
          ],
        }),
      ),
    )
    renderList()

    expect(await screen.findByText('Recommendations need more data')).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('Earned credits for INF361 are missing.')).toBeVisible()
    expect(screen.getByText('Add it in your profile, then update the ranking.')).toBeVisible()
    expect(screen.getByText('Showing what can be ranked from the data we have.')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Open profile' })).toHaveAttribute(
      'href',
      '/courses?panel=profile',
    )
    expect(await screen.findByRole('heading', { name: 'Software Engineering' })).toBeVisible()
  })

  it('offers no profile remedy for missing prerequisite rules, which the profile cannot supply', async () => {
    recommendCourses.mockResolvedValue(
      ok(
        response([], {
          complete: false,
          missing_data: [
            { field: 'prerequisites', message: 'Prerequisite rules were not supplied.' },
          ],
        }),
      ),
    )
    renderList()

    expect(await screen.findByText('Recommendations need more data')).toBeVisible()
    expect(screen.getByText('Prerequisite rules were not supplied.')).toBeVisible()
    expect(
      screen.getByText('Rankings will appear here when this data becomes available.'),
    ).toBeVisible()
    expect(screen.queryByText(/Add it in your profile/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Open profile' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open profile' })).not.toBeInTheDocument()
  })

  it('uses onOpenProfile when the page supplies one', async () => {
    recommendCourses.mockResolvedValue(
      ok(response([], { complete: false, missing_data: [{ field: 'x', message: 'Gap.' }] })),
    )
    const onOpenProfile = vi.fn()
    const user = userEvent.setup()
    renderList({ onOpenProfile })

    await user.click(await screen.findByRole('button', { name: 'Open profile' }))
    expect(onOpenProfile).toHaveBeenCalledOnce()
    expect(screen.queryByText('No course to recommend right now')).not.toBeInTheDocument()
  })
})

describe('ranking status line and Update ranking (BYTAN-28)', () => {
  it('says the budget is not applied and offers nothing while remaining credits are unknown', async () => {
    recommendCourses.mockResolvedValue(ok(response(RANKED)))
    renderList({ remainingCredits: undefined })

    expect(await screen.findByText('Credit budget not applied yet.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Update ranking' })).not.toBeInTheDocument()
    expect(recommendCourses.mock.calls[0]?.[0]?.query).toEqual({ limit: 5 })
  })

  it('offers Update ranking when the settled credits differ, and refetches only on the press', async () => {
    recommendCourses.mockResolvedValueOnce(ok(response(RANKED)))
    const user = userEvent.setup()
    const { rerenderWith } = renderList()
    await screen.findByText('Credit budget not applied yet.')

    rerenderWith({ remainingCredits: 7 })
    expect(screen.getByText('Selection changed. Rank for 7 remaining credits?')).toBeVisible()
    expect(recommendCourses).toHaveBeenCalledTimes(1)

    const reordered = [CORE, PLAN, LATER]
    recommendCourses.mockResolvedValueOnce(
      ok(response(reordered, { credit_budget: { applied: true, remaining_credits: 7 } })),
    )
    await user.click(screen.getByRole('button', { name: 'Update ranking' }))

    expect(recommendCourses).toHaveBeenCalledTimes(2)
    expect(recommendCourses.mock.calls[1]?.[0]?.query).toEqual({ limit: 5, remaining_credits: 7 })
    expect(await screen.findByText('Ranked for 7 remaining credits.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Update ranking' })).not.toBeInTheDocument()
    expect(screen.getByText('Ranking updated. 3 courses.')).toBeInTheDocument()
    const titles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(titles).toEqual(['Software Engineering', 'Project Management', 'Databases'])
  })

  it('offers a way back to the unbudgeted ranking when the applied budget no longer has a figure', async () => {
    recommendCourses.mockResolvedValueOnce(ok(response(RANKED)))
    const user = userEvent.setup()
    const { rerenderWith } = renderList()
    await screen.findByText('Credit budget not applied yet.')

    rerenderWith({ remainingCredits: 7 })
    recommendCourses.mockResolvedValueOnce(
      ok(response(RANKED, { credit_budget: { applied: true, remaining_credits: 7 } })),
    )
    await user.click(screen.getByRole('button', { name: 'Update ranking' }))
    expect(await screen.findByText('Ranked for 7 remaining credits.')).toBeVisible()

    rerenderWith({ remainingCredits: undefined, creditsPending: true })
    expect(screen.getByText('Ranked for 7 remaining credits.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Update ranking' })).not.toBeInTheDocument()

    rerenderWith({ remainingCredits: undefined, creditsPending: false })
    expect(screen.getByText('Selection changed. Rank without a credit budget?')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Update ranking' }))

    // The unbudgeted ranking is still cached, so going back to it needs no new request.
    expect(await screen.findByText('Credit budget not applied yet.')).toBeVisible()
    expect(recommendCourses).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('button', { name: 'Update ranking' })).not.toBeInTheDocument()
  })

  it('keeps the old rows and disables the button while the update is in flight', async () => {
    recommendCourses.mockResolvedValueOnce(ok(response(RANKED)))
    const user = userEvent.setup()
    const { rerenderWith } = renderList()
    await screen.findByText('Credit budget not applied yet.')

    rerenderWith({ remainingCredits: 4 })
    recommendCourses.mockReturnValueOnce(new Promise(() => {}))
    await user.click(screen.getByRole('button', { name: 'Update ranking' }))

    const busy = await screen.findByRole('button', { name: 'Updating ranking…' })
    expect(busy).toBeDisabled()
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(3)
    expect(screen.getByRole('heading', { name: 'Project Management' })).toBeVisible()
  })

  it('does not call a selection stale once credits are applied, or while the check is still loading', async () => {
    recommendCourses.mockResolvedValueOnce(ok(response(RANKED)))
    const user = userEvent.setup()
    const { rerenderWith } = renderList()
    await screen.findByText('Credit budget not applied yet.')

    rerenderWith({ remainingCredits: 7 })
    recommendCourses.mockResolvedValueOnce(
      ok(response(RANKED, { credit_budget: { applied: true, remaining_credits: 7 } })),
    )
    await user.click(screen.getByRole('button', { name: 'Update ranking' }))
    await screen.findByText('Ranked for 7 remaining credits.')

    rerenderWith({ remainingCredits: 7 })
    expect(screen.queryByText(/Selection changed/)).not.toBeInTheDocument()
    rerenderWith({ remainingCredits: undefined, creditsPending: true })
    expect(screen.queryByText(/Selection changed/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Update ranking' })).not.toBeInTheDocument()
    expect(screen.getByText('Ranked for 7 remaining credits.')).toBeVisible()
  })

  it('does not hide the status slot behind an error', async () => {
    recommendCourses.mockResolvedValue(failure(500))
    renderList({ remainingCredits: 3 })

    expect(await screen.findByRole('alert')).toBeVisible()
    expect(screen.queryByText(/Credit budget not applied yet/)).not.toBeInTheDocument()
  })
})
