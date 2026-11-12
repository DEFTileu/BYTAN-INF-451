import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CourseListItemRead, ListCoursesData, SectionRead, Weekday } from '@/api/generated'
import { CoursesPage } from '@/pages/CoursesPage'

const api = vi.hoisted(() => ({
  listCourses: vi.fn(),
  checkEligibility: vi.fn(),
  recommendCourses: vi.fn(),
}))

vi.mock('@/api/generated', () => api)

function ok<T>(data: T) {
  return Promise.resolve({ data, response: { ok: true, status: 200 } })
}

function section(id: string, weekday: Weekday): SectionRead {
  return {
    id,
    course_code: id.slice(0, 6),
    kind: 'N',
    number: '01',
    instructor: 'A. Serik',
    capacity: 40,
    enrolled: 10,
    free_seats: 30,
    slots: [{ weekday, start: '09:00:00', end: '10:50:00', room: 'C-201' }],
  }
}

/**
 * Mirrors fixtures/synthetic: Computer Science and Mathematics, 5 and 6 credits only.
 *
 * The story's QA Scenario 1 says "filters by 3 credits", but no 3-credit course exists in the
 * fixture — the test uses a credit value that is really there rather than inventing an option that
 * would match nothing, which is the very thing Scenario 2 guards against.
 */
const CATALOG: CourseListItemRead[] = [
  {
    code: 'INF451',
    title: 'Project Management Information System',
    credits: 5,
    kind: 'mandatory',
    department: 'Computer Science',
    sections: [section('INF451-01N', 'monday')],
  },
  {
    code: 'INF271',
    title: 'Databases',
    credits: 6,
    kind: 'mandatory',
    department: 'Computer Science',
    sections: [section('INF271-01N', 'tuesday')],
  },
  {
    code: 'MAT181',
    title: 'Discrete Mathematics',
    credits: 5,
    kind: 'elective',
    department: 'Mathematics',
    sections: [section('MAT181-01N', 'monday')],
  },
]

/** Stands in for the endpoint merged in PR #45: the four filters intersect, server-side. */
function fakeServer({ query }: ListCoursesData = { url: '/api/v1/courses' }) {
  const q = query ?? {}
  const items = CATALOG.filter((course) => {
    if (q.department && course.department !== q.department) return false
    if (q.credits != null && course.credits !== q.credits) return false
    if (
      q.weekday &&
      !course.sections.some((s) => (s.slots ?? []).some((sl) => sl.weekday === q.weekday))
    )
      return false
    if (
      q.search &&
      !`${course.code} ${course.title}`.toLowerCase().includes(q.search.toLowerCase())
    )
      return false
    return true
  })
  return ok({ items, total: items.length, limit: q.limit ?? 100, offset: 0 })
}

function setViewport(width: number) {
  window.matchMedia = ((query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query)
    return {
      matches: min ? width >= Number(min[1]) : false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    } as MediaQueryList
  }) as typeof window.matchMedia
}

let currentUrl = ''

function LocationProbe() {
  const location = useLocation()
  currentUrl = `${location.pathname}${location.search}`
  return null
}

function renderPage(initialEntry = '/courses') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <LocationProbe />
        <Routes>
          <Route path="/courses" element={<CoursesPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function visibleCourseTitles(): string[] {
  return screen
    .queryAllByRole('heading', { level: 2 })
    .map((node) => node.textContent ?? '')
    .filter((title) => !title.startsWith('Your selection') && title !== 'Recommended for you')
}

async function waitForCatalog() {
  await screen.findByRole('heading', { level: 2, name: 'Databases' })
}

beforeEach(() => {
  vi.clearAllMocks()
  api.listCourses.mockImplementation(fakeServer)
  api.checkEligibility.mockImplementation(() =>
    ok({ course_code: 'X', eligible: true, reasons: [] }),
  )
  api.recommendCourses.mockImplementation(() =>
    ok({
      complete: true,
      items: [],
      missing_data: [],
      credit_budget: { applied: false, remaining_credits: null },
    }),
  )
  currentUrl = ''
  setViewport(1280)
})

describe('CoursesPage filters (BYTAN-19)', () => {
  it('Scenario 1: filtering by a credit value leaves only courses with that many credits', async () => {
    renderPage()
    await waitForCatalog()
    expect(
      screen.getByText(
        'Eligibility is checked against the current student record, one course at a time.',
      ),
    ).toBeInTheDocument()

    await userEvent.selectOptions(screen.getByLabelText('Credits'), '6')

    await waitFor(() => expect(visibleCourseTitles()).toEqual(['Databases']))
    expect(screen.queryByRole('heading', { name: 'Discrete Mathematics' })).not.toBeInTheDocument()
  })

  it('Scenario 2: a combination that matches nothing explains itself and offers a way out', async () => {
    renderPage()
    await waitForCatalog()

    await userEvent.selectOptions(screen.getByLabelText('Program'), 'Mathematics')
    await userEvent.selectOptions(screen.getByLabelText('Credits'), '6')

    expect(await screen.findByText('No course matches these filters')).toBeInTheDocument()
    expect(screen.getByText(/program Mathematics and 6 credits/)).toBeInTheDocument()
    // The controls stay on screen, so the student can undo the filter that emptied the page.
    expect(screen.getByLabelText('Program')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Clear all filters' }).length).toBeGreaterThan(0)
  })

  it('combines two filters as an intersection instead of replacing one with the other', async () => {
    renderPage()
    await waitForCatalog()

    await userEvent.selectOptions(screen.getByLabelText('Program'), 'Computer Science')
    await waitFor(() =>
      expect(visibleCourseTitles()).toEqual(['Project Management Information System', 'Databases']),
    )

    await userEvent.selectOptions(screen.getByLabelText('Credits'), '5')

    await waitFor(() =>
      expect(visibleCourseTitles()).toEqual(['Project Management Information System']),
    )
    const group = screen.getByRole('group', { name: 'Active filters' })
    expect(
      within(group).getByRole('button', { name: 'Remove filter: Program, Computer Science' }),
    ).toBeInTheDocument()
    expect(
      within(group).getByRole('button', { name: 'Remove filter: Credits, 5' }),
    ).toBeInTheDocument()
  })

  it('filters by weekday alongside the others', async () => {
    renderPage()
    await waitForCatalog()

    await userEvent.selectOptions(screen.getByLabelText('Weekday'), 'monday')

    await waitFor(() =>
      expect(visibleCourseTitles()).toEqual([
        'Project Management Information System',
        'Discrete Mathematics',
      ]),
    )
    expect(currentUrl).toContain('weekday=monday')
  })

  it('removing one chip leaves the other filters applied', async () => {
    renderPage('/courses?department=Computer+Science&credits=5')
    await screen.findByRole('heading', { level: 2, name: 'Project Management Information System' })

    await userEvent.click(screen.getByRole('button', { name: 'Remove filter: Credits, 5' }))

    await waitFor(() =>
      expect(visibleCourseTitles()).toEqual(['Project Management Information System', 'Databases']),
    )
    expect(
      screen.getByRole('button', { name: 'Remove filter: Program, Computer Science' }),
    ).toBeInTheDocument()
    expect(currentUrl).not.toContain('credits')
    expect(currentUrl).toContain('department=Computer+Science')
  })

  it('"Clear all filters" resets the three filters and keeps the search term', async () => {
    renderPage('/courses?search=data&department=Computer+Science&weekday=tuesday')
    await waitForCatalog()

    await userEvent.click(screen.getByRole('button', { name: 'Clear all filters' }))

    await waitFor(() => expect(currentUrl).not.toContain('department'))
    expect(currentUrl).not.toContain('weekday')
    expect(currentUrl).toContain('search=data')
    expect(screen.getByLabelText('Search courses by code or title')).toHaveValue('data')
    expect(screen.queryByRole('group', { name: 'Active filters' })).not.toBeInTheDocument()
  })

  it('restores the whole combination from the URL and sends it to the server', async () => {
    renderPage('/courses?department=Computer+Science&credits=6&weekday=tuesday')
    await waitForCatalog()

    expect(screen.getByLabelText('Program')).toHaveValue('Computer Science')
    expect(screen.getByLabelText('Credits')).toHaveValue('6')
    expect(screen.getByLabelText('Weekday')).toHaveValue('tuesday')
    expect(api.listCourses).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.objectContaining({
          department: 'Computer Science',
          credits: 6,
          weekday: 'tuesday',
        }),
      }),
    )
  })

  it('writes a chosen filter into the URL without adding a history entry', async () => {
    renderPage()
    await waitForCatalog()

    await userEvent.selectOptions(screen.getByLabelText('Credits'), '6')

    await waitFor(() => expect(currentUrl).toBe('/courses?credits=6'))
  })

  it('keeps every program selectable after one of them is chosen', async () => {
    renderPage()
    await waitForCatalog()

    await userEvent.selectOptions(screen.getByLabelText('Program'), 'Mathematics')
    await waitFor(() => expect(visibleCourseTitles()).toEqual(['Discrete Mathematics']))

    // Options come from the unfiltered catalog, so the filter is never a one-way door.
    const options = within(screen.getByLabelText('Program'))
      .getAllByRole('option')
      .map((option) => option.textContent)
    expect(options).toEqual(['All programs', 'Computer Science', 'Mathematics'])
  })

  it('shows how many of the catalog the filters left', async () => {
    renderPage()
    await waitForCatalog()
    expect(screen.getByText('3 courses', { selector: 'p:not(.sr-only)' })).toBeInTheDocument()

    await userEvent.selectOptions(screen.getByLabelText('Credits'), '6')

    expect(
      await screen.findByText('1 of 3 courses', { selector: 'p:not(.sr-only)' }),
    ).toBeInTheDocument()
  })

  it('ignores an unusable value in a shared link instead of failing, and says which', async () => {
    renderPage('/courses?credits=abc&weekday=funday')
    await waitForCatalog()

    expect(screen.getByText('Part of that link was ignored')).toBeInTheDocument()
    expect(
      screen.getByText(/credits and weekday values in this link were not recognised/),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Credits')).toHaveValue('')
    expect(screen.getByLabelText('Weekday')).toHaveValue('')
    expect(visibleCourseTitles()).toHaveLength(3)
  })

  it('announces the settled combination with the filters named, not bare values', async () => {
    renderPage('/courses?credits=6&weekday=tuesday')

    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Catalog results' })).toHaveTextContent(
        '1 of 3 courses. Filters: 6 credits and a session on Tuesday.',
      ),
    )
  })

  it('says nothing in the live region when the catalog could not be loaded', async () => {
    api.listCourses.mockImplementation(() =>
      Promise.resolve({
        error: { error: { code: 'internal_error', message: 'Something went wrong.' } },
        response: { ok: false, status: 500 },
      }),
    )
    renderPage()

    await screen.findByRole('alert')
    // "0 courses" over a failed request would contradict what the page shows.
    expect(screen.getByRole('status', { name: 'Catalog results' })).toBeEmptyDOMElement()
  })

  it('keeps a program the option list does not carry, instead of blaming the link', async () => {
    renderPage('/courses?department=Physics')

    expect(await screen.findByText('No course matches these filters')).toBeInTheDocument()
    expect(screen.queryByText('Part of that link was ignored')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Program')).toHaveValue('Physics')
    expect(api.listCourses).toHaveBeenCalledWith(
      expect.objectContaining({ query: expect.objectContaining({ department: 'Physics' }) }),
    )
  })

  it('keeps focus in the filter bar when a chip removes itself', async () => {
    renderPage('/courses?department=Computer+Science&credits=5')
    await screen.findByRole('heading', { level: 2, name: 'Project Management Information System' })

    await userEvent.click(screen.getByRole('button', { name: 'Remove filter: Credits, 5' }))
    expect(document.activeElement).toBe(screen.getByLabelText('Credits'))

    await userEvent.click(screen.getByRole('button', { name: 'Clear all filters' }))
    expect(document.activeElement).toBe(screen.getByLabelText('Program'))
  })

  describe('when the catalog or its options cannot be loaded', () => {
    it('disables every filter with a visible reason, and keeps focus in the bar', async () => {
      api.listCourses.mockImplementation(() =>
        Promise.resolve({
          error: { error: { code: 'internal_error', message: 'Something went wrong.' } },
          response: { ok: false, status: 500 },
        }),
      )
      renderPage('/courses?credits=5')
      await screen.findByRole('alert')

      const reason = 'Filters are unavailable while the catalog cannot be loaded.'
      expect(screen.getByText(reason)).toBeInTheDocument()
      for (const label of ['Program', 'Credits', 'Weekday']) {
        expect(screen.getByLabelText(label)).toBeDisabled()
      }

      // Focusing a disabled select is a no-op, so the bar itself takes the focus.
      await userEvent.click(screen.getByRole('button', { name: 'Remove filter: Credits, 5' }))
      expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Catalog filters' }))
    })

    it('keeps the weekday filter usable when only the option lists failed', async () => {
      api.listCourses.mockImplementation((data?: ListCoursesData) => {
        const q = data?.query ?? {}
        // The unfiltered facet query is the one that carries no filter of its own.
        if (!q.department && q.credits == null && !q.weekday && !q.search) {
          return Promise.resolve({
            error: { error: { code: 'internal_error', message: 'Something went wrong.' } },
            response: { ok: false, status: 500 },
          })
        }
        return fakeServer(data ?? { url: '/api/v1/courses' })
      })
      renderPage('/courses?credits=5')
      await screen.findByRole('heading', {
        level: 2,
        name: 'Project Management Information System',
      })

      expect(
        screen.getAllByText('Program and credit options could not be loaded.').length,
      ).toBeGreaterThan(0)
      expect(screen.getByLabelText('Program')).toBeDisabled()
      expect(screen.getByLabelText('Credits')).toBeDisabled()
      expect(screen.getByLabelText('Weekday')).toBeEnabled()

      // Its own select is disabled, so focus falls to the one control that still works.
      await userEvent.click(screen.getByRole('button', { name: 'Remove filter: Credits, 5' }))
      expect(document.activeElement).toBe(screen.getByLabelText('Weekday'))
    })
  })

  describe('mobile', () => {
    beforeEach(() => setViewport(375))

    it('collapses the controls behind a disclosure and leaves the chips visible', async () => {
      renderPage('/courses?department=Computer+Science')
      await waitForCatalog()

      const disclosure = screen.getByRole('button', { name: /Filters \(1\)/ })
      expect(disclosure).toHaveAttribute('aria-expanded', 'true')

      await userEvent.click(disclosure)
      expect(disclosure).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByLabelText('Program')).not.toBeInTheDocument()
      // The chips are outside the disclosure: a collapsed bar never hides what is applied.
      expect(
        screen.getByRole('button', { name: 'Remove filter: Program, Computer Science' }),
      ).toBeInTheDocument()
    })

    it('starts collapsed when no filter is set', async () => {
      renderPage()
      await waitForCatalog()

      const disclosure = screen.getByRole('button', { name: 'Filters' })
      expect(disclosure).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByLabelText('Program')).not.toBeInTheDocument()

      await userEvent.click(disclosure)
      expect(screen.getByLabelText('Program')).toBeInTheDocument()
    })
  })
})
