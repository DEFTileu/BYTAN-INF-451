import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CourseDetailRead, ReasonRead } from '@/api/generated'
import { CourseLockExplanation } from '@/features/courses/CourseLockExplanation'

const { getCourse } = vi.hoisted(() => ({ getCourse: vi.fn() }))
vi.mock('@/api/generated', () => ({ getCourse }))

function requirement(code: string, courses: string[], message = 'Server requirement message.') {
  return { code, courses, message, blocking: true } satisfies ReasonRead
}

function success(code: string, title: string) {
  const data: CourseDetailRead = { code, title, credits: 5, kind: 'mandatory' }
  return { data, response: { ok: true, status: 200 } }
}

function failure(status: number) {
  return {
    error: { error: { code: 'data_unavailable', message: 'Catalog unavailable.' } },
    response: { ok: false, status },
  }
}

function renderExplanation(reasons: ReasonRead[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/courses?department=CS&search=INF361&semester=fall']}>
        <CourseLockExplanation reasons={reasons} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  getCourse.mockReset()
})

describe('lock explanations (BYTAN-22)', () => {
  it('lists every missing prerequisite with authoritative titles and preserves every reason', async () => {
    getCourse.mockImplementation(({ path }: { path: { code: string } }) =>
      Promise.resolve(success(path.code, path.code === 'INF151' ? 'Programming' : 'Databases')),
    )
    renderExplanation([
      requirement('missing_prerequisite', ['INF151', 'INF271'], 'Pass the prerequisites first.'),
      requirement('credit_limit_exceeded', [], 'Credit limit exceeded.'),
      { code: 'in_study_plan', message: 'In your study plan.', blocking: false },
    ])

    const missing = screen.getByRole('list', { name: 'Missing prerequisites' })
    expect(await within(missing).findByRole('link', { name: 'INF151 — Programming' })).toBeVisible()
    expect(await within(missing).findByRole('link', { name: 'INF271 — Databases' })).toBeVisible()
    expect(screen.getByText('Take first')).toBeVisible()
    expect(screen.getByText('Pass the prerequisites first.')).toBeVisible()
    expect(screen.getByText('Credit limit exceeded.')).toBeVisible()
    expect(screen.getByText('In your study plan.')).toBeVisible()
    expect(getCourse).toHaveBeenCalledTimes(2)
    expect(getCourse).toHaveBeenCalledWith({
      path: { code: 'INF151' },
      signal: expect.any(AbortSignal),
    })
  })

  it('uses encoded structured course codes for native links while retaining other query parameters', async () => {
    const code = 'INF/1 &?=2'
    getCourse.mockResolvedValue(success(code, 'Official title'))
    renderExplanation([
      requirement('missing_prerequisite', [code], 'A message naming WRONG999 is not parsed.'),
    ])
    const link = await screen.findByRole('link', { name: `${code} — Official title` })
    expect(link).toHaveAttribute(
      'href',
      '/courses?department=CS&search=INF%2F1+%26%3F%3D2&semester=fall',
    )
    await userEvent.tab()
    expect(link).toHaveFocus()
    expect(getCourse).toHaveBeenCalledWith({ path: { code }, signal: expect.any(AbortSignal) })
  })

  it('distinguishes a co-requisite as Take together instead of Take first', async () => {
    getCourse.mockResolvedValue(success('MAT101', 'Calculus'))
    renderExplanation([requirement('missing_corequisite', ['MAT101'], 'Take with MAT101.')])

    expect(await screen.findByRole('link', { name: 'MAT101 — Calculus' })).toBeVisible()
    expect(screen.getByText('Take together')).toBeVisible()
    expect(screen.queryByText('Take first')).not.toBeInTheDocument()
    expect(screen.getByText('Take with MAT101.')).toBeVisible()
  })

  it('keeps code navigation available while a title is loading', () => {
    getCourse.mockReturnValue(new Promise(() => {}))
    renderExplanation([requirement('missing_prerequisite', ['INF151'])])

    expect(screen.getByRole('link', { name: 'INF151 — Loading title…' })).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('INF151: Loading title…')
    expect(screen.getByText('Server requirement message.')).toBeVisible()
  })

  it('retries unavailable titles without hiding the server explanation or inventing a name', async () => {
    getCourse.mockResolvedValue(failure(503))
    renderExplanation([requirement('missing_prerequisite', ['INF151'])])

    expect(await screen.findByRole('link', { name: 'INF151 — Title unavailable' })).toBeVisible()
    expect(screen.getByText('Server requirement message.')).toBeVisible()
    getCourse.mockResolvedValue(success('INF151', 'Programming'))
    await userEvent.click(screen.getByRole('button', { name: 'Retry title for INF151' }))
    expect(await screen.findByRole('link', { name: 'INF151 — Programming' })).toBeVisible()
    expect(getCourse).toHaveBeenCalledTimes(2)
  })

  it('names unknown catalog entries honestly and offers no ineffective retry', async () => {
    getCourse.mockResolvedValue(failure(404))
    renderExplanation([requirement('missing_prerequisite', ['UNKNOWN'])])

    expect(
      await screen.findByRole('link', { name: 'UNKNOWN — Course not found in catalog' }),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: /Retry title/ })).not.toBeInTheDocument()
  })

  it('keeps reasons without structured courses and does not invent prerequisite navigation', () => {
    renderExplanation([
      requirement('missing_prerequisite', [], 'Pass INF151 first.'),
      { ...requirement('missing_prerequisite', ['INF271']), blocking: false },
      requirement('already_passed', ['INF361'], 'Already passed INF361.'),
    ])

    expect(screen.getByText('Pass INF151 first.')).toBeVisible()
    expect(screen.getByText('Already passed INF361.')).toBeVisible()
    expect(screen.queryByText('Take first')).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(getCourse).not.toHaveBeenCalled()
  })
})
