import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AppLayout } from '@/components/AppLayout'
import { AuthProvider } from '@/features/auth/AuthProvider'

const { getCurrentAccount, logout } = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  logout: vi.fn(),
}))

vi.mock('@/api/generated', () => ({ getCurrentAccount, logout }))

function renderLayout(initialEntry = '/courses') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/login" element={<div>Login page</div>} />
            <Route element={<AppLayout />}>
              <Route path="/courses" element={<div>Courses content</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  getCurrentAccount.mockReset()
  logout.mockReset()
})

/** Logout moved inside the account menu (docs/design/account-menu.md), so it has to be opened. */
async function openAccountMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: /Your account/ }))
}

describe('AppLayout', () => {
  it('logged-in state: shows the nav, the account email and the account menu', async () => {
    getCurrentAccount.mockResolvedValue({
      data: { id: '1', email: 'student@sdu.edu.kz', created_at: '2026-01-01T00:00:00Z' },
      response: { ok: true, status: 200 },
    })
    const user = userEvent.setup()
    renderLayout()

    expect(await screen.findByText('student@sdu.edu.kz')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Courses' })).toBeInTheDocument()

    // The header row carries one control now — the trigger. Log out is an item inside its panel.
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
    await openAccountMenu(user)
    expect(screen.getByRole('menuitem', { name: 'Log out' })).toBeInTheDocument()
  })

  it('brand: the header logo is decorative, so the home link is still named just "BYTAN"', async () => {
    getCurrentAccount.mockResolvedValue({
      data: { id: '1', email: 'student@sdu.edu.kz', created_at: '2026-01-01T00:00:00Z' },
      response: { ok: true, status: 200 },
    })
    renderLayout()

    const home = await screen.findByRole('link', { name: 'BYTAN' })
    expect(home).toHaveAttribute('href', '/')
    expect(home.querySelector('img')).toHaveAttribute('src', '/brand/bytan-mark.svg')
    // An `alt` on the mark would make the link announce the product name twice.
    expect(within(home).queryByRole('img')).not.toBeInTheDocument()
  })

  it('logged-out state: shows Log in / Get started and no Courses nav item', async () => {
    // AppLayout supports this state directly per docs/design/auth-register-login.md §6.1, even
    // though the current route table (ProtectedRoute) never actually mounts AppLayout while
    // logged out — it redirects to /login first. Rendered here without that guard.
    getCurrentAccount.mockResolvedValue({
      error: { error: { code: 'not_authenticated', message: 'x' } },
      response: { ok: false, status: 401 },
    })
    renderLayout()

    expect(await screen.findByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Get started' })).toHaveAttribute('href', '/register')
    expect(screen.queryByRole('link', { name: 'Courses' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Your account/ })).not.toBeInTheDocument()
  })

  it('logout: clicking Log out ends the session and returns to /login', async () => {
    getCurrentAccount.mockResolvedValue({
      data: { id: '1', email: 'student@sdu.edu.kz', created_at: '2026-01-01T00:00:00Z' },
      response: { ok: true, status: 200 },
    })
    logout.mockResolvedValue({ data: {}, response: { ok: true, status: 204 } })
    const user = userEvent.setup()
    renderLayout()

    await openAccountMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Log out' }))

    expect(await screen.findByText('Login page')).toBeInTheDocument()
    expect(logout).toHaveBeenCalled()
  })

  it('logout: shows "Logging out…" and keeps the menu open while the request is in flight', async () => {
    getCurrentAccount.mockResolvedValue({
      data: { id: '1', email: 'student@sdu.edu.kz', created_at: '2026-01-01T00:00:00Z' },
      response: { ok: true, status: 200 },
    })
    let resolveLogout!: (value: unknown) => void
    logout.mockReturnValue(
      new Promise((resolve) => {
        resolveLogout = resolve
      }),
    )
    const user = userEvent.setup()
    renderLayout()

    await openAccountMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Log out' }))

    const item = await screen.findByRole('menuitem', { name: 'Logging out…' })
    expect(item).toHaveAttribute('aria-busy', 'true')
    // The panel stays open: closing it would leave the student with no feedback at all.
    expect(screen.getByRole('menu')).toBeInTheDocument()

    resolveLogout({ data: {}, response: { ok: true, status: 204 } })
    await screen.findByText('Login page')
  })
})
