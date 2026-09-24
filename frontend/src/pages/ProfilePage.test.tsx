import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import type { StudentProfileRead } from '@/api/generated'
import { ProfilePage } from '@/pages/ProfilePage'

const { getStudentProfile } = vi.hoisted(() => ({ getStudentProfile: vi.fn() }))

vi.mock('@/api/generated', () => ({ getStudentProfile }))

const PROFILE: StudentProfileRead = {
  program: 'Information Systems',
  year: 3,
  credit_limit: 21,
  earned_credits: 16,
  passed_count: 3,
  failed_count: 1,
  completed: [
    {
      code: 'INF151',
      title: 'Programming',
      credits: 5,
      grade: 'A',
      passed: true,
      earned_credits: 5,
    },
    {
      code: 'INF271',
      title: 'Databases',
      credits: 6,
      grade: 'F',
      passed: false,
      earned_credits: 0,
    },
  ],
  unknown_codes: [],
}

async function renderPage(profile: StudentProfileRead = PROFILE) {
  getStudentProfile.mockResolvedValue({ data: profile, response: { ok: true, status: 200 } })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      {/* The header's back control is a `<Link>`, so a router has to be in scope. */}
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  // Wait for the query to settle rather than asserting against the skeleton.
  expect(await screen.findByText('Information Systems')).toBeInTheDocument()
}

describe('ProfilePage', () => {
  it('shows the program, year and earned credits', async () => {
    await renderPage()

    expect(screen.getByText('Year of study')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('Credits earned')).toBeInTheDocument()
    expect(screen.getByText('16')).toBeInTheDocument()
    expect(screen.getByText('Credit limit')).toBeInTheDocument()
    expect(screen.getByText('21')).toBeInTheDocument()
  })

  it('lists the completed courses with a pass and fail tally', async () => {
    await renderPage()

    expect(screen.getByRole('heading', { name: 'Completed courses' })).toBeInTheDocument()
    expect(screen.getByText('3 passed · 1 not passed')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Programming' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Databases' })).toBeInTheDocument()
  })

  it('warns about a course the catalog does not know and says it is uncounted', async () => {
    await renderPage({
      ...PROFILE,
      unknown_codes: ['ZZZ999'],
      completed: [
        { code: 'ZZZ999', title: null, credits: null, grade: 'B', passed: true, earned_credits: 0 },
      ],
    })

    // Two live regions are on this page (the sr-only count and this notice), so anchor on the
    // notice's own heading rather than on the role alone.
    const notice = screen
      .getByText(/could not be matched to this semester’s catalog/)
      .closest('[role="status"]')
    expect(notice).toHaveTextContent('ZZZ999')
    expect(notice).toHaveTextContent(/left out of your earned credits/)
  })

  it('says nothing about unmatched courses when there are none', async () => {
    await renderPage()

    expect(screen.queryByText(/could not be matched/)).not.toBeInTheDocument()
  })

  it('announces the transcript size once loading settles', async () => {
    await renderPage()

    expect(screen.getByText('2 completed courses on record')).toBeInTheDocument()
  })

  it('offers the way back to the assistant it was opened from', async () => {
    await renderPage()

    const back = screen.getByRole('link', { name: 'Back to the registration assistant' })
    expect(back).toHaveAttribute('href', '/assistant')
  })

  it('does not claim an empty transcript when the request failed', async () => {
    // `isPending` is false on an error and the list is empty, so a naive announcement would read
    // "0 completed courses on record" right next to an alert saying the load failed.
    getStudentProfile.mockResolvedValue({
      error: { error: { code: 'data_unavailable', message: 'Not loaded yet.' } },
      response: { ok: false, status: 503 },
    })
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ProfilePage />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your profile')
    expect(screen.queryByText(/completed courses on record/)).not.toBeInTheDocument()
    expect(screen.getByText('Your transcript could not be loaded')).toBeInTheDocument()
  })
})
