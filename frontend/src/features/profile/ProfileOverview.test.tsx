import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { StudentProfileRead } from '@/api/generated'
import { ProfileOverview } from '@/features/profile/ProfileOverview'

const { getStudentProfile, getCurrentAccount } = vi.hoisted(() => ({
  getStudentProfile: vi.fn(),
  getCurrentAccount: vi.fn(),
}))

vi.mock('@/api/generated', () => ({ getStudentProfile, getCurrentAccount }))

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

async function renderPage(
  profile: StudentProfileRead = PROFILE,
  firstName: string | null = 'Aigerim',
) {
  getStudentProfile.mockResolvedValue({ data: profile, response: { ok: true, status: 200 } })
  getCurrentAccount.mockResolvedValue({
    data: {
      id: 'account-1',
      email: 'student@sdu.edu.kz',
      first_name: firstName,
      last_name: firstName ? 'Nurlanqyzy' : null,
    },
    response: { ok: true, status: 200 },
  })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <ProfileOverview />
    </QueryClientProvider>,
  )
  // Wait for the query to settle rather than asserting against the skeleton.
  expect(await screen.findByText('Information Systems')).toBeInTheDocument()
}

describe('ProfileOverview', () => {
  it('shows the program, year and earned credits', async () => {
    await renderPage()

    expect(await screen.findByText('Aigerim Nurlanqyzy')).toBeInTheDocument()
    expect(screen.getByText('Year of study')).toBeInTheDocument()
    expect(screen.getByText(/^Year 3/)).toBeInTheDocument()
    expect(screen.getByText('Credits earned')).toBeInTheDocument()
    expect(screen.getByText('16')).toBeInTheDocument()
    expect(screen.queryByText('Credit limit')).not.toBeInTheDocument()
    expect(screen.queryByText('21')).not.toBeInTheDocument()
  })

  it('keeps the compact profile useful when the account has no name', async () => {
    await renderPage(PROFILE, null)

    expect(screen.queryByText('Aigerim Nurlanqyzy')).not.toBeInTheDocument()
    expect(screen.getByText('Information Systems')).toBeInTheDocument()
  })

  it('hides the credit limit when there is none', async () => {
    await renderPage({ ...PROFILE, credit_limit: null })

    expect(screen.getByText('Credits earned')).toBeInTheDocument()
    expect(screen.queryByText('Credit limit')).not.toBeInTheDocument()
    expect(screen.queryByText('per semester')).not.toBeInTheDocument()
  })

  it('omits credit-limit warnings when the platform has not provided one', async () => {
    await renderPage({
      ...PROFILE,
      source: 'sdu_platform',
      credit_limit: null,
      credit_limit_known: false,
    })

    expect(screen.queryByText('Credit limit')).not.toBeInTheDocument()
    expect(screen.queryByText('Unknown')).not.toBeInTheDocument()
    expect(screen.queryByText('not provided by SDU Platform')).not.toBeInTheDocument()
    expect(screen.getByText('Credits earned')).toBeInTheDocument()
    expect(screen.queryByText(/unlimited/i)).not.toBeInTheDocument()
  })

  it('keeps course history out of the Profile tab', async () => {
    await renderPage()

    expect(screen.queryByRole('heading', { name: 'Completed courses' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Programming' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Databases' })).not.toBeInTheDocument()
    expect(screen.getByText('Credits earned')).toBeInTheDocument()
  })
})
