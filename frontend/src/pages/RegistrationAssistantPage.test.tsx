import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '@/features/auth/AuthProvider'
import { RegistrationAssistantPage } from '@/pages/RegistrationAssistantPage'

const { getCurrentAccount, logout } = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  logout: vi.fn(),
}))

vi.mock('@/api/generated', () => ({ getCurrentAccount, logout }))

/**
 * The sidebar's account menu reads the session and its `Profile` item is a `<Link>`, so the page
 * needs a query client, the auth provider and a router in scope. In the app all three are above it:
 * this screen only mounts behind `ProtectedRoute`.
 */
function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter>
          <RegistrationAssistantPage />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  getCurrentAccount.mockReset()
  logout.mockReset()
  getCurrentAccount.mockResolvedValue({
    data: { id: '1', email: 'student@sdu.edu.kz', created_at: '2026-01-01T00:00:00Z' },
    response: { ok: true, status: 200 },
  })
})

const REQUIRED_COURSES = ['Database Systems', 'Software Engineering', 'Project Management']

async function answerRequired(user: ReturnType<typeof userEvent.setup>) {
  for (const course of REQUIRED_COURSES) {
    await user.click(screen.getByRole('checkbox', { name: new RegExp(course) }))
  }
  await user.click(screen.getByRole('button', { name: 'Submit' }))
}

async function answerElective(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('radio', { name: /Machine Learning/ }))
  await user.click(screen.getByRole('button', { name: 'Submit' }))
}

describe('RegistrationAssistantPage', () => {
  it('walks the required -> elective flow to the completion message', async () => {
    const user = userEvent.setup()
    renderPage()

    await answerRequired(user)
    expect(
      screen.getByText('Choose one course from the Data Science elective group.'),
    ).toBeInTheDocument()

    await answerElective(user)
    expect(screen.getByText(/Your semester is complete/)).toBeInTheDocument()
    // The canvas's plan follows the answers: every step done once both are in.
    const plan = screen.getByRole('list', { name: 'Registration plan' })
    expect(within(plan).getByText(/Review timetable/)).toHaveTextContent('Review timetable, done')
  })

  it('does not complete the semester with only a partial required answer', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('checkbox', { name: /Database Systems/ }))
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    expect(screen.queryByText(/Your semester is complete/)).not.toBeInTheDocument()
  })

  it('echoes a composer message as a user bubble and clears the input', async () => {
    const user = userEvent.setup()
    renderPage()

    const input = screen.getByPlaceholderText('Ask BYTAN…')
    await user.type(input, 'What electives are left?')
    await user.click(screen.getByRole('button', { name: 'Send message' }))

    expect(screen.getByText('What electives are left?')).toBeInTheDocument()
    expect(input).toHaveValue('')
  })

  it('does not send an empty composer message', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Send message' }))

    // Nothing to echo, and the assistant's scripted first message is unaffected.
    expect(screen.getByText(/I found/, { selector: 'p' })).toBeInTheDocument()
  })

  it('keeps a completed chat answered after switching away and back', async () => {
    const user = userEvent.setup()
    renderPage()

    await answerRequired(user)
    await answerElective(user)
    expect(screen.getByText(/Your semester is complete/)).toBeInTheDocument()

    const sidebar = screen.getByLabelText('Chat history and profile')
    await user.click(within(sidebar).getByRole('button', { name: 'New chat' }))
    expect(screen.getByRole('button', { name: 'Submit' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Fall semester plan' }))

    // The first chat's timetable is still complete, and its questions must read back as answered
    // (a summary list), not reopen as a pending question the student has to redo.
    expect(screen.getByText(/Your semester is complete/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument()
  })

  it('opens the account menu from the sidebar, and the profile is an item inside it', async () => {
    const user = userEvent.setup()
    renderPage()

    // The bottom row is no longer a direct link to /profile — it is the account menu's trigger
    // (docs/design/account-menu.md). /profile stays reachable, one item in.
    const trigger = await screen.findByRole('button', { name: /Your account/ })
    expect(screen.queryByRole('link', { name: /Your profile/ })).not.toBeInTheDocument()

    await user.click(trigger)

    const profile = screen.getByRole('menuitem', { name: 'Profile' })
    expect(profile).toHaveAttribute('href', '/profile')
    // Focus lands there on open, so it is still a two-keystroke path.
    expect(profile).toHaveFocus()
  })
})
