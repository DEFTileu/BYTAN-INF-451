import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { SectionRead } from '@/api/generated'
import { SectionList } from '@/features/courses/SectionList'
import { SeatsAsOf } from '@/features/courses/SeatsAsOf'
import { latestSeatsFetchedAt } from '@/lib/seats'

const { refreshCourseSections } = vi.hoisted(() => ({ refreshCourseSections: vi.fn() }))
vi.mock('@/api/generated', () => ({ refreshCourseSections }))

function section(overrides: Partial<SectionRead> = {}): SectionRead {
  return {
    id: 'INF271-1N',
    course_code: 'INF271',
    kind: 'N',
    number: '1',
    capacity: 30,
    enrolled: 10,
    free_seats: 20,
    slots: [],
    ...overrides,
  }
}

function renderList(sections: SectionRead[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  render(
    <QueryClientProvider client={client}>
      <SectionList sections={sections} courseCode="INF271" />
    </QueryClientProvider>,
  )
  return invalidate
}

describe('seat freshness', () => {
  beforeEach(() => refreshCourseSections.mockReset())

  it('picks the newest snapshot time and ignores sections without one', () => {
    expect(
      latestSeatsFetchedAt([
        section({ seats_fetched_at: '2026-10-07T04:00:00Z' }),
        section({ id: 'b', seats_fetched_at: '2026-10-07T05:30:00Z' }),
        section({ id: 'c', seats_fetched_at: null }),
      ]),
    ).toBe('2026-10-07T05:30:00Z')
    expect(latestSeatsFetchedAt([section()])).toBeNull()
  })

  it('renders nothing without a time and a clock time with one', () => {
    const { container, rerender } = render(<SeatsAsOf at={null} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<SeatsAsOf at="2026-10-07T04:00:00Z" />)
    expect(screen.getByText(/Seats as of/)).toHaveTextContent(/Seats as of \d{2}:\d{2}/)
  })

  it('shows no freshness or refresh control for demo sections', () => {
    renderList([section()])
    expect(screen.queryByText(/Seats as of/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Refresh seats/ })).not.toBeInTheDocument()
  })

  it('refreshes one course and invalidates the queries that show its seats', async () => {
    refreshCourseSections.mockResolvedValue({
      data: { sections: [], fetched_at: '2026-10-07T06:00:00Z' },
      response: { ok: true, status: 200 },
    })
    const invalidate = renderList([section({ seats_fetched_at: '2026-10-07T04:00:00Z' })])

    expect(screen.getByText(/Seats as of/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Refresh seats for INF271' }))

    await waitFor(() => expect(refreshCourseSections).toHaveBeenCalledOnce())
    expect(refreshCourseSections.mock.calls[0]?.[0].path).toEqual({ code: 'INF271' })
    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['courses'] })
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['course', 'INF271'] })
    })
  })

  it('says the numbers are unchanged when the refresh fails', async () => {
    refreshCourseSections.mockResolvedValue({
      error: { error: { code: 'data_unavailable', message: 'down' } },
      response: { ok: false, status: 503 },
    })
    renderList([section({ seats_fetched_at: '2026-10-07T04:00:00Z' })])

    await userEvent.click(screen.getByRole('button', { name: 'Refresh seats for INF271' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/unchanged/)
  })
})
