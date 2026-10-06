import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TranscriptOverview } from '@/features/profile/TranscriptOverview'

const { getLiveTranscript, getStudentProfile, useAccountQuery } = vi.hoisted(() => ({
  getLiveTranscript: vi.fn(),
  getStudentProfile: vi.fn(),
  useAccountQuery: vi.fn(),
}))

vi.mock('@/api/generated', () => ({ getLiveTranscript, getStudentProfile }))
vi.mock('@/features/auth/session', () => ({ useAccountQuery }))

const LIVE = {
  cumulative_gpa: 3.42,
  passed_credits: 40,
  total_credits: 45,
  semesters: [
    {
      number: 2,
      gpa: 3.75,
      total_credits: 22,
      passed_credits: 18,
      courses: [
        {
          code: 'INF151',
          title: 'Programming Principles',
          credits: 5,
          ects: 6,
          grade_percent: 91,
          letter_grade: 'A-',
          grade_point: '3.67',
          passed: true,
        },
      ],
    },
  ],
}

function ok<T>(data: T) {
  return { data, response: { ok: true, status: 200 } }
}

function renderTranscript() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <TranscriptOverview />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useAccountQuery.mockReturnValue({ data: { profile_source: 'sdu_platform' } })
  getLiveTranscript.mockResolvedValue(ok(LIVE))
  getStudentProfile.mockResolvedValue(
    ok({
      completed: [
        {
          code: 'INF151',
          title: 'Local course',
          credits: 5,
          grade: 'A',
          passed: true,
          earned_credits: 5,
        },
      ],
      passed_count: 1,
      failed_count: 0,
    }),
  )
})

describe('TranscriptOverview', () => {
  it('shows SDU semester details and every reported course value', async () => {
    renderTranscript()

    expect(await screen.findByText('Programming Principles')).toBeInTheDocument()
    expect(screen.getByText('3.42')).toBeInTheDocument()
    expect(screen.getByText('45')).toBeInTheDocument()
    expect(screen.getByText('40')).toBeInTheDocument()
    expect(screen.getByText('Semester 2')).toBeInTheDocument()
    expect(screen.getByText('Platform GPA 3.75 · 18 of 22 credit units passed')).toBeInTheDocument()
    expect(screen.getByText('91')).toBeInTheDocument()
    expect(screen.getByText('A-')).toBeInTheDocument()
    expect(screen.getByText('3.67')).toBeInTheDocument()
    expect(screen.getByText('Passed')).toBeInTheDocument()
  })

  it('uses the local transcript for a non-SDU account', async () => {
    useAccountQuery.mockReturnValue({ data: { profile_source: 'bytan' } })
    renderTranscript()

    expect(await screen.findByRole('heading', { name: 'Local course' })).toBeInTheDocument()
    expect(getLiveTranscript).not.toHaveBeenCalled()
  })

  it('shows an empty state when SDU has no semester records', async () => {
    getLiveTranscript.mockResolvedValue(ok({ ...LIVE, semesters: [] }))
    renderTranscript()

    expect(await screen.findByText('No transcript entries available')).toBeInTheDocument()
    expect(screen.getByText(/live SDU transcript returned no course rows/)).toBeInTheDocument()
  })

  it('shows course rows without invented aggregates when the live integration supplies only courses', async () => {
    getLiveTranscript.mockResolvedValue(
      ok({
        ...LIVE,
        cumulative_gpa: null,
        total_credits: null,
        passed_credits: null,
        semesters: [{ ...LIVE.semesters[0], gpa: null, total_credits: null, passed_credits: null }],
      }),
    )
    renderTranscript()

    expect(await screen.findByText('Programming Principles')).toBeInTheDocument()
    expect(screen.queryByText('Platform cumulative GPA')).not.toBeInTheDocument()
    expect(screen.queryByText(/Platform GPA/)).not.toBeInTheDocument()
    expect(screen.getByText('91')).toBeInTheDocument()
  })

  it('shows only supplied semester aggregates in a partial response', async () => {
    getLiveTranscript.mockResolvedValue(
      ok({
        ...LIVE,
        cumulative_gpa: null,
        total_credits: null,
        passed_credits: 18,
        semesters: [{ ...LIVE.semesters[0], gpa: 3.75, total_credits: null }],
      }),
    )
    renderTranscript()

    expect(await screen.findByText('Programming Principles')).toBeInTheDocument()
    expect(screen.getByText('Platform GPA 3.75 · 18 passed credit units')).toBeInTheDocument()
    expect(screen.getByText('Platform passed credit units')).toBeInTheDocument()
    expect(screen.queryByText('Platform total credit units')).not.toBeInTheDocument()
    expect(screen.queryByText(/Unknown of/)).not.toBeInTheDocument()
  })

  it('shows a retryable error and retries the live request', async () => {
    const user = userEvent.setup()
    getLiveTranscript
      .mockResolvedValueOnce({
        error: {
          error: { code: 'data_unavailable', message: 'Transcript is temporarily unavailable.' },
        },
        response: { ok: false, status: 503 },
      })
      .mockResolvedValueOnce(ok(LIVE))
    renderTranscript()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Transcript is temporarily unavailable.',
    )
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Programming Principles')).toBeInTheDocument()
    expect(getLiveTranscript).toHaveBeenCalledTimes(2)
  })
})
