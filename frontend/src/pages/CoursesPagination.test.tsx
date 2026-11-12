import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CourseListItemRead, ListCoursesData } from '@/api/generated'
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

function course(n: number): CourseListItemRead {
  return {
    code: `CRS${String(n).padStart(3, '0')}`,
    title: `Course ${n}`,
    credits: 5,
    kind: 'elective',
    department: 'Computer Science',
    sections: [],
  }
}

const CATALOG = Array.from({ length: 101 }, (_, i) => course(i + 1))

function fakeServer({ query }: ListCoursesData = { url: '/api/v1/courses' }) {
  const q = query ?? {}
  const matching = CATALOG.filter(
    (c) => !q.search || `${c.code} ${c.title}`.toLowerCase().includes(q.search.toLowerCase()),
  )
  const offset = q.offset ?? 0
  const limit = q.limit ?? 100
  return ok({
    items: matching.slice(offset, offset + limit),
    total: matching.length,
    limit,
    offset,
  })
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/courses']}>
        <Routes>
          <Route path="/courses" element={<CoursesPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const loadMore = () => screen.findByRole('button', { name: 'Load more courses' })

beforeEach(() => {
  vi.clearAllMocks()
  window.matchMedia = ((query: string) =>
    ({
      matches: true,
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }) as unknown as MediaQueryList) as typeof window.matchMedia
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
})

describe('Catalog pagination', () => {
  it('reaches the 101st course, with an honest range until then', async () => {
    renderPage()
    await screen.findByRole('heading', { level: 2, name: 'Course 100' })

    expect(screen.getAllByText('Showing 100 of 101 courses').length).toBeGreaterThan(0)
    expect(screen.queryByRole('heading', { level: 2, name: 'Course 101' })).not.toBeInTheDocument()

    await userEvent.click(await loadMore())
    await screen.findByRole('heading', { level: 2, name: 'Course 101' })

    expect(screen.getAllByText('101 courses').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /load more courses/i })).not.toBeInTheDocument()
    expect(api.listCourses).toHaveBeenCalledWith({
      query: expect.objectContaining({ limit: 100, offset: 100 }),
    })
  })

  it('keeps the loaded courses and offers a retry when the next page fails', async () => {
    renderPage()
    await screen.findByRole('heading', { level: 2, name: 'Course 100' })

    api.listCourses.mockImplementationOnce(() =>
      Promise.resolve({
        error: { error: { code: 'internal_error', message: 'Something went wrong.' } },
        response: { ok: false, status: 500 },
      }),
    )
    await userEvent.click(await loadMore())

    await screen.findByText('The next courses could not be loaded')
    expect(screen.getByRole('heading', { level: 2, name: 'Course 100' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Retry loading more courses' }))
    await screen.findByRole('heading', { level: 2, name: 'Course 101' })
    expect(screen.queryByText('The next courses could not be loaded')).not.toBeInTheDocument()
  })

  it('starts from the first page again when the search changes', async () => {
    renderPage()
    await userEvent.click(await loadMore())
    await screen.findByRole('heading', { level: 2, name: 'Course 101' })

    await userEvent.type(screen.getByLabelText('Search courses by code or title'), 'Course 7')

    await waitFor(() => {
      expect(api.listCourses).toHaveBeenLastCalledWith({
        query: expect.objectContaining({ search: 'Course 7', offset: 0 }),
      })
    })
    await screen.findByRole('heading', { level: 2, name: 'Course 7' })
    expect(screen.queryByRole('heading', { level: 2, name: 'Course 101' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /load more courses/i })).not.toBeInTheDocument()
  })
})
