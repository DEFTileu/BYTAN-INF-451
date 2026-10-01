import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AppLayout } from '@/components/AppLayout'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { LoginPage } from '@/pages/LoginPage'
import { ProtectedRoute } from '@/routes/ProtectedRoute'

const { getCurrentAccount, getSignInMethods, login, logout } = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  getSignInMethods: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
}))

vi.mock('@/api/generated', () => ({ getCurrentAccount, getSignInMethods, login, logout }))

const ACCOUNT = { id: '1', email: 'student@sdu.edu.kz', created_at: '2026-01-01T00:00:00Z' }

function authenticated() {
  return { data: ACCOUNT, response: { ok: true, status: 200 } }
}

function unauthenticated() {
  return {
    error: { error: { code: 'not_authenticated', message: 'Not authenticated.' } },
    response: { ok: false, status: 401 },
  }
}

/**
 * A minimal stand-in for `routes/index.tsx` — real `CoursesPage` would drag in course-catalog
 * fetching that this suite has no reason to mock. The composition (`ProtectedRoute` → `AppLayout`
 * → page) is what's under test, not `CoursesPage` itself.
 */
function renderApp(initialEntry: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                <Route path="/courses" element={<div>Courses page</div>} />
              </Route>
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  getCurrentAccount.mockReset()
  getSignInMethods.mockReset()
  getSignInMethods.mockResolvedValue({
    data: {
      sdu: { available: false },
      sdu_platform: { available: false },
      email: { available: true },
    },
    response: { ok: true, status: 200 },
  })
  login.mockReset()
  logout.mockReset()
})

describe('session restore', () => {
  it('renders the authenticated shell when the boot session check succeeds (page reload)', async () => {
    getCurrentAccount.mockResolvedValue(authenticated())
    renderApp('/courses')

    expect(await screen.findByText('Courses page')).toBeInTheDocument()
    expect(screen.getByText('student@sdu.edu.kz')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Your account/ })).toBeInTheDocument()
  })

  it('redirects to /login when the boot session check 401s', async () => {
    getCurrentAccount.mockResolvedValue(unauthenticated())
    renderApp('/courses')

    expect(await screen.findByRole('heading', { name: 'Log in to BYTAN' })).toBeInTheDocument()
    expect(screen.queryByText('Courses page')).not.toBeInTheDocument()
  })
})

describe('protected route redirect-back', () => {
  it('redirects an anonymous visitor to /login with ?next=, and explains why', async () => {
    getCurrentAccount.mockResolvedValue(unauthenticated())
    renderApp('/courses')

    await screen.findByRole('heading', { name: 'Log in to BYTAN' })
    expect(screen.getByText('You need to log in to see this.')).toBeInTheDocument()
  })

  it('returns the visitor to the original path after logging in', async () => {
    getCurrentAccount.mockResolvedValue(unauthenticated())
    login.mockResolvedValue(authenticated())
    const user = userEvent.setup()
    renderApp('/courses')

    await screen.findByRole('heading', { name: 'Log in to BYTAN' })
    await user.type(await screen.findByLabelText(/^Email/), 'student@sdu.edu.kz')
    await user.type(screen.getByLabelText(/^Password/), 'correct-horse')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('Courses page')).toBeInTheDocument()
  })
})

/** Logout is an item in the account menu now (docs/design/account-menu.md), so it is two steps. */
async function logOut(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /Your account/ }))
  await user.click(screen.getByRole('menuitem', { name: 'Log out' }))
}

describe('logout', () => {
  it('clears the session and returns to the login screen', async () => {
    getCurrentAccount.mockResolvedValue(authenticated())
    logout.mockResolvedValue({ data: {}, response: { ok: true, status: 204 } })
    const user = userEvent.setup()
    renderApp('/courses')

    await screen.findByText('Courses page')
    await logOut(user)

    expect(await screen.findByRole('heading', { name: 'Log in to BYTAN' })).toBeInTheDocument()
    expect(logout).toHaveBeenCalled()
  })

  it('still ends the local session when the logout request itself fails', async () => {
    getCurrentAccount.mockResolvedValue(authenticated())
    logout.mockResolvedValue({}) // network failure — unwrap() throws
    const user = userEvent.setup()
    renderApp('/courses')

    await screen.findByText('Courses page')
    await logOut(user)

    expect(await screen.findByRole('heading', { name: 'Log in to BYTAN' })).toBeInTheDocument()
  })
})
