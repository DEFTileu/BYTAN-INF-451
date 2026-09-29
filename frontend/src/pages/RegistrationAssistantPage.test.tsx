import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { assert, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '@/features/auth/AuthProvider'
import { RegistrationAssistantPage } from '@/pages/RegistrationAssistantPage'
import { ProtectedRoute } from '@/routes/ProtectedRoute'

const { getCurrentAccount, getStudentProfile, logout } = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  getStudentProfile: vi.fn(),
  logout: vi.fn(),
}))

vi.mock('@/api/generated', () => ({ getCurrentAccount, getStudentProfile, logout }))

/**
 * The sidebar's account menu reads the session and its `Profile` item is a `<Link>`, so the page
 * needs a query client, the auth provider and a router in scope. In the app all three are above it,
 * and it mounts behind `ProtectedRoute` — which is also what opens the profile dialog over it.
 */
async function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const view = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/assistant']}>
          <Routes>
            <Route element={<ProtectedRoute />}>
              <Route path="/assistant" element={<RegistrationAssistantPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
  // `ProtectedRoute` renders the page only once the session check resolves.
  await screen.findByRole('button', { name: /Your account/ })
  return view
}

beforeEach(() => {
  getCurrentAccount.mockReset()
  logout.mockReset()
  getCurrentAccount.mockResolvedValue({
    data: { id: '1', email: 'student@sdu.edu.kz', created_at: '2026-01-01T00:00:00Z' },
    response: { ok: true, status: 200 },
  })
  getStudentProfile.mockResolvedValue({
    data: {
      program: 'Information Systems',
      year: 3,
      credit_limit: 30,
      earned_credits: 0,
      passed_count: 0,
      failed_count: 0,
      completed: [],
      unknown_codes: [],
    },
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
    await renderPage()

    await answerRequired(user)
    expect(
      screen.getByText('Choose one course from the Data Science elective group.'),
    ).toBeInTheDocument()

    await answerElective(user)
    expect(screen.getByText(/Your semester is complete/)).toBeInTheDocument()
  })

  it('does not complete the semester with only a partial required answer', async () => {
    const user = userEvent.setup()
    await renderPage()

    await user.click(screen.getByRole('checkbox', { name: /Database Systems/ }))
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    expect(screen.queryByText(/Your semester is complete/)).not.toBeInTheDocument()
  })

  it('echoes a composer message as a user bubble and clears the input', async () => {
    const user = userEvent.setup()
    await renderPage()

    const input = screen.getByPlaceholderText('Ask BYTAN…')
    await user.type(input, 'What electives are left?')
    await user.click(screen.getByRole('button', { name: 'Send message' }))

    expect(screen.getByText('What electives are left?')).toBeInTheDocument()
    expect(input).toHaveValue('')
  })

  it('does not send an empty composer message', async () => {
    const user = userEvent.setup()
    await renderPage()

    await user.click(screen.getByRole('button', { name: 'Send message' }))

    // Nothing to echo, and the assistant's scripted first message is unaffected.
    expect(screen.getByText(/I found/, { selector: 'p' })).toBeInTheDocument()
  })

  it('keeps a completed chat answered after switching away and back', async () => {
    const user = userEvent.setup()
    await renderPage()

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

  it('collapsed rail: the logo takes the top slot and the toggle stays keyboard-operable', async () => {
    const user = userEvent.setup()
    await renderPage()

    const sidebar = screen.getByLabelText('Chat history and profile')
    await user.click(within(sidebar).getByRole('button', { name: 'Collapse history' }))

    const toggle = within(sidebar).getByRole('button', { name: 'Open history' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    // Both the mark and the "Open history" chevron are in that slot; which of the two is painted
    // is `.rail-toggle-*` in the page stylesheet (hover/focus on a pointer device, the chevron
    // outright under `@media (hover: none)`). Both are decorative, so the button keeps one name.
    const mark = toggle.querySelector('img')
    expect(mark).not.toBeNull()
    expect(mark).toHaveAttribute('src', '/brand/bytan-mark.svg')
    expect(toggle.querySelector('.rail-toggle-chevron')).not.toBeNull()
    expect(within(toggle).queryByRole('img')).not.toBeInTheDocument()

    // Focus is half of that reveal, so the button has to take it and act on a keypress. (Whether
    // the cross-fade actually paints is a CSS question jsdom cannot answer — see the PR notes.)
    toggle.focus()
    expect(toggle).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(within(sidebar).getByRole('button', { name: 'Collapse history' })).toBeInTheDocument()
  })

  it('brand: the logo reaches the rail, the phone top bar and both assistant avatars, all decorative', async () => {
    const user = userEvent.setup()
    const { container } = await renderPage()

    const MARK = 'img[src="/brand/bytan-mark.svg"]'
    const sidebar = screen.getByLabelText('Chat history and profile')
    // The phone header is `sm:hidden` — styled away above 640px, but still in the DOM for jsdom.
    const phoneBar = screen.getByRole('button', { name: 'Open chat history' }).closest('header')
    assert(phoneBar, 'the phone top bar should be a <header>')

    // Rail header + phone top bar + the first assistant turn's avatar. jsdom reports 1024px, so
    // the rail starts open and its header — not the collapse toggle — is what carries the mark.
    expect(container.querySelectorAll(MARK)).toHaveLength(3)
    expect(sidebar.querySelectorAll(MARK)).toHaveLength(1)
    expect(phoneBar.querySelectorAll(MARK)).toHaveLength(1)

    // The second assistant turn only exists once the first question is answered, so the fourth
    // mark has to be driven to: asserting it on first paint would pass with that avatar deleted.
    await answerRequired(user)
    expect(container.querySelectorAll(MARK)).toHaveLength(4)
    expect(sidebar.querySelectorAll(MARK)).toHaveLength(1)
    expect(phoneBar.querySelectorAll(MARK)).toHaveLength(1)

    // All four are decorative: `alt=""` keeps an `<img>` out of the accessibility tree, so no
    // avatar or mark announces the product name beside the wordmark that already does. (The
    // `queryAllByRole` line is the weaker half — a lucide `<svg>` has no `img` role to begin
    // with — so the `alt` assertion below is what actually holds the marks to it.)
    expect(screen.queryAllByRole('img')).toHaveLength(0)
    container.querySelectorAll(MARK).forEach((mark) => expect(mark).toHaveAttribute('alt', ''))
  })

  it('opens the account menu from the sidebar, and the profile is an item inside it', async () => {
    const user = userEvent.setup()
    await renderPage()

    // The bottom row is the account menu's trigger (docs/design/account-menu.md); the profile is
    // one item in, and opens as a dialog over this page rather than navigating away from it.
    const trigger = await screen.findByRole('button', { name: /Your account/ })
    expect(screen.queryByRole('link', { name: /Your profile/ })).not.toBeInTheDocument()

    await user.click(trigger)

    const profile = screen.getByRole('menuitem', { name: 'Profile' })
    expect(profile).toHaveAttribute('href', '/assistant?panel=profile')
    // Focus lands there on open, so it is still a two-keystroke path.
    expect(profile).toHaveFocus()
  })

  it('Profile opens as a dialog over the chat, and closing it keeps the conversation', async () => {
    const user = userEvent.setup()
    await renderPage()

    await answerRequired(user)

    await user.click(screen.getByRole('button', { name: /Your account/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Profile' }))

    expect(screen.getByRole('dialog', { name: 'Your profile and settings' })).toBeInTheDocument()
    expect(await screen.findByText('Information Systems')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // A /profile route used to unmount this page, and the answered question went with it.
    expect(
      screen.getByText('Choose one course from the Data Science elective group.'),
    ).toBeInTheDocument()
  })
})
