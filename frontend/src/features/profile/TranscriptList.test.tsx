import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import type { CompletedCourseRead } from '@/api/generated'
import { TranscriptList } from '@/features/profile/TranscriptList'

const PASSED: CompletedCourseRead = {
  code: 'INF151',
  title: 'Programming Principles',
  credits: 5,
  grade: 'A',
  passed: true,
  earned_credits: 5,
}

const FAILED: CompletedCourseRead = {
  code: 'INF271',
  title: 'Databases',
  credits: 6,
  grade: 'F',
  passed: false,
  earned_credits: 0,
}

const OFF_CATALOG: CompletedCourseRead = {
  code: 'ZZZ999',
  title: null,
  credits: null,
  grade: 'B',
  passed: true,
  earned_credits: 0,
}

function renderList(overrides: Partial<Parameters<typeof TranscriptList>[0]> = {}) {
  const props = {
    attempts: [PASSED],
    isLoading: false,
    error: null as unknown,
    onRetry: vi.fn(),
    ...overrides,
  }
  render(<TranscriptList {...props} />)
  return props
}

describe('TranscriptList', () => {
  it('lists an attempt with its code, title, credits and grade', () => {
    renderList()

    expect(screen.getByText('INF151')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Programming Principles' })).toBeInTheDocument()
    expect(screen.getByText('5 credits')).toBeInTheDocument()
    expect(screen.getByText('Grade A')).toBeInTheDocument()
  })

  it('labels the outcome in text, not only by colour', () => {
    renderList({ attempts: [PASSED, FAILED] })

    expect(screen.getByText('Passed')).toBeInTheDocument()
    expect(screen.getByText('Not passed')).toBeInTheDocument()
  })

  it('says a course is not in the catalog instead of showing a blank title', () => {
    renderList({ attempts: [OFF_CATALOG] })

    expect(
      screen.getByRole('heading', { name: /Not in this semester’s catalog/ }),
    ).toBeInTheDocument()
    // Never "0 credits" — an unknown weight and a zero weight are different facts.
    expect(screen.getByText('Credits unknown')).toBeInTheDocument()
  })

  it('marks the credits of a failed attempt as not earned', () => {
    renderList({ attempts: [FAILED] })

    expect(screen.getByText('6 credits (not earned)')).toBeInTheDocument()
  })

  it('says so when no grade was reported', () => {
    renderList({ attempts: [{ ...PASSED, grade: null }] })

    expect(screen.getByText('Grade not reported')).toBeInTheDocument()
  })

  it('shows a busy state while loading instead of an empty page', () => {
    renderList({ isLoading: true, attempts: [] })

    expect(screen.getByLabelText('Loading your transcript')).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByText(/No completed courses/)).not.toBeInTheDocument()
  })

  it('explains an empty transcript rather than showing "no data"', () => {
    renderList({ attempts: [] })

    expect(screen.getByText(/No completed courses on record yet/)).toBeInTheDocument()
    expect(screen.getByText(/imported from the SDU portal/)).toBeInTheDocument()
  })

  it('shows the server message and a retry control on a retryable error', async () => {
    const error = new ApiError(503, {
      error: { code: 'data_unavailable', message: 'Your transcript is not loaded yet.' },
    })
    const props = renderList({ attempts: [], error })

    expect(screen.getByRole('alert')).toHaveTextContent('Could not load your profile')
    expect(screen.getByText('Your transcript is not loaded yet.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(props.onRetry).toHaveBeenCalledOnce()
  })

  it('does not offer retry when retrying cannot help', () => {
    const error = new ApiError(404, { error: { code: 'not_found', message: 'No such student.' } })
    renderList({ attempts: [], error })

    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('keeps both attempts of a retake on the record', () => {
    renderList({
      attempts: [FAILED, { ...FAILED, grade: 'B', passed: true, earned_credits: 6 }],
    })

    expect(screen.getAllByRole('heading', { name: 'Databases' })).toHaveLength(2)
    expect(screen.getByText('Passed')).toBeInTheDocument()
    expect(screen.getByText('Not passed')).toBeInTheDocument()
  })
})
