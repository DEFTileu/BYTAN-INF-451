import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '@/features/auth/AuthProvider'
import { ProfileDialog, type ProfileTab } from '@/features/profile/ProfileDialog'

const { getCurrentAccount, getStudentProfile, getAccountStudies, getLiveTranscript } = vi.hoisted(
  () => ({
    getCurrentAccount: vi.fn(),
    getStudentProfile: vi.fn(),
    getAccountStudies: vi.fn(),
    getLiveTranscript: vi.fn(),
  }),
)

vi.mock('@/api/generated', () => ({
  getCurrentAccount,
  getStudentProfile,
  getAccountStudies,
  getLiveTranscript,
}))

const ACCOUNT = {
  id: '1',
  email: 'student@sdu.edu.kz',
  created_at: '2026-01-01T00:00:00Z',
  first_name: null,
  last_name: null,
  profile_source: 'bytan',
  profile_editable: true,
}
const PROFILE = {
  program: 'Computer Science',
  year: 3,
  earned_credits: 112,
  credit_limit: 30,
  passed_count: 1,
  failed_count: 0,
  completed: [
    {
      code: 'INF151',
      title: 'Programming Principles',
      credits: 5,
      grade: 'A',
      passed: true,
      earned_credits: 5,
    },
  ],
}

function ok<T>(data: T) {
  return { data, response: { ok: true, status: 200 } }
}

/** The dialog's tab is its caller's state; this stands in for the assistant's URL param. */
function Harness({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<ProfileTab>('profile')
  return <ProfileDialog tab={tab} onTabChange={setTab} onClose={onClose} />
}

function renderDialog(account = ACCOUNT) {
  getCurrentAccount.mockResolvedValue(ok(account))
  const onClose = vi.fn()
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        {/* The Studies section links back to the profile tab, so a router is in scope. */}
        <MemoryRouter>
          <Harness onClose={onClose} />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
  return { onClose }
}

beforeEach(() => {
  getCurrentAccount.mockResolvedValue(ok(ACCOUNT))
  getStudentProfile.mockResolvedValue(ok(PROFILE))
  getAccountStudies.mockResolvedValue(
    ok({ program: 'Computer Science', year: 3, credit_limit: 30 }),
  )
})

describe('ProfileDialog', () => {
  it('opens on the profile tab with the program, credits and transcript', async () => {
    renderDialog()

    expect(screen.getByRole('dialog', { name: 'Your profile and settings' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Profile' })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByText('Computer Science')).toBeInTheDocument()
    expect(screen.getByText('112')).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Programming Principles' }),
    ).not.toBeInTheDocument()
    expect(getLiveTranscript).not.toHaveBeenCalled()
  })

  it('loads course history only after the Transcript tab is selected', async () => {
    const user = userEvent.setup()
    renderDialog()

    await screen.findByText('Computer Science')
    expect(getLiveTranscript).not.toHaveBeenCalled()
    await user.click(screen.getByRole('tab', { name: 'Transcript' }))

    expect(
      await screen.findByRole('heading', { name: 'Programming Principles' }),
    ).toBeInTheDocument()
    expect(getLiveTranscript).not.toHaveBeenCalled()
  })

  it('requests the live SDU transcript only when that tab is opened', async () => {
    const user = userEvent.setup()
    getLiveTranscript.mockResolvedValue(
      ok({
        cumulative_gpa: 3.42,
        passed_credits: 40,
        total_credits: 45,
        semesters: [
          {
            number: 1,
            gpa: 3.42,
            total_credits: 45,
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
      }),
    )
    const account = { ...ACCOUNT, profile_source: 'sdu_platform' }
    renderDialog(account)

    await screen.findByText('Computer Science')
    expect(getLiveTranscript).not.toHaveBeenCalled()
    await user.click(screen.getByRole('tab', { name: 'Transcript' }))

    expect(await screen.findByText('3.42')).toBeInTheDocument()
    expect(getLiveTranscript).toHaveBeenCalledOnce()
  })

  it('arrow keys step through the panes, one form group per pane', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByRole('tab', { name: 'Profile' }))
    await user.keyboard('{ArrowDown}')

    expect(screen.getByRole('tab', { name: 'Transcript' })).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowDown}')

    const account = screen.getByRole('tab', { name: 'Account' })
    expect(account).toHaveAttribute('aria-selected', 'true')
    expect(account).toHaveFocus()
    // Name and email share the Account pane; nothing else is on it.
    expect(await screen.findByRole('region', { name: 'Name' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Email' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Password' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Password' })).not.toBeInTheDocument()

    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('region', { name: 'Studies' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Name' })).not.toBeInTheDocument()

    await user.keyboard('{End}')
    expect(screen.getByRole('region', { name: 'Studies' })).toBeInTheDocument()
    await user.keyboard('{Home}')
    expect(screen.getByRole('tab', { name: 'Profile' })).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{End}')

    // Wraps at the end, in both directions.
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('tab', { name: 'Profile' })).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowUp}')
    expect(screen.getByRole('tab', { name: 'Studies' })).toHaveAttribute('aria-selected', 'true')
  })

  it('the close button hands closing back to the caller', async () => {
    const user = userEvent.setup()
    const { onClose } = renderDialog()

    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('a press on the backdrop closes it; one that starts inside the box does not', () => {
    const { onClose } = renderDialog()
    const dialog = screen.getByRole('dialog')
    // jsdom lays nothing out, so give the box a place on screen.
    dialog.getBoundingClientRect = () =>
      ({ left: 100, right: 400, top: 100, bottom: 400 }) as DOMRect

    // A MouseEvent carries the coordinates the handler reads; jsdom has no PointerEvent.
    const press = (type: 'pointerdown' | 'pointerup', clientX: number, clientY: number) =>
      document.body.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, clientY }))

    // Starts inside (a text selection dragged past the edge), ends outside: stays open.
    press('pointerdown', 200, 200)
    press('pointerup', 20, 20)
    expect(onClose).not.toHaveBeenCalled()

    // Pressed and released on the backdrop.
    press('pointerdown', 20, 20)
    press('pointerup', 20, 20)
    expect(onClose).toHaveBeenCalledOnce()
  })
})
