import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import type { CourseRead } from '@/api/generated'
import { CourseList } from '@/features/courses/CourseList'

const COURSE: CourseRead = {
  code: 'INF451',
  title: 'Project Management Information System',
  credits: 5,
  kind: 'mandatory',
  department: 'Computer Science',
}

function renderList(overrides: Partial<Parameters<typeof CourseList>[0]> = {}) {
  const props = {
    courses: [COURSE],
    isLoading: false,
    error: null as unknown,
    search: '',
    onRetry: vi.fn(),
    onClearSearch: vi.fn(),
    ...overrides,
  }
  render(<CourseList {...props} />)
  return props
}

describe('CourseList', () => {
  it('renders each course with its code, title and credits', () => {
    renderList()

    expect(screen.getByText('INF451')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Project Management Information System' }),
    ).toBeInTheDocument()
    expect(screen.getByText('5')).toBeInTheDocument()
  })

  it('labels a mandatory course in text, not only by colour', () => {
    renderList()

    expect(screen.getByText('Mandatory')).toBeInTheDocument()
  })

  it('shows a busy state while loading instead of an empty page', () => {
    renderList({ isLoading: true, courses: [] })

    expect(screen.getByLabelText('Loading courses')).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByText(/No course/)).not.toBeInTheDocument()
  })

  it('explains an empty catalog rather than showing "no data"', () => {
    renderList({ courses: [] })

    expect(screen.getByText(/No courses are listed for this semester yet/)).toBeInTheDocument()
    expect(screen.getByText(/imported from the SDU portal/)).toBeInTheDocument()
  })

  it('offers to clear the search when a search returns nothing', async () => {
    const props = renderList({ courses: [], search: 'zzz' })

    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }))

    expect(props.onClearSearch).toHaveBeenCalledOnce()
  })

  it('shows the server message and a retry control on a retryable error', async () => {
    const error = new ApiError(503, {
      error: { code: 'data_unavailable', message: 'The catalog is not loaded yet.' },
    })
    const props = renderList({ courses: [], error })

    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the course catalog')
    expect(screen.getByText('The catalog is not loaded yet.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(props.onRetry).toHaveBeenCalledOnce()
  })

  it('does not offer retry when retrying cannot help', () => {
    const error = new ApiError(404, { error: { code: 'not_found', message: 'No such course.' } })
    renderList({ courses: [], error })

    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })
})
