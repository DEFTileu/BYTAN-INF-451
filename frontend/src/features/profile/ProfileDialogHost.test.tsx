import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useNavigationType, useRoutes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '@/features/auth/AuthProvider'
import { ProfileDialogHost } from '@/features/profile/ProfileDialogHost'
import { routes } from '@/routes'

const api = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  getStudentProfile: vi.fn(),
  getAccountStudies: vi.fn(),
  logout: vi.fn(),
}))

vi.mock('@/api/generated', () => api)

function ok<T>(data: T) {
  return Promise.resolve({ data, response: { ok: true, status: 200 } })
}

beforeEach(() => {
  vi.clearAllMocks()
  api.getCurrentAccount.mockImplementation(() =>
    ok({
      id: '1',
      email: 'student@sdu.edu.kz',
      created_at: '2026-01-01T00:00:00Z',
      first_name: null,
      last_name: null,
    }),
  )
  api.getStudentProfile.mockImplementation(() =>
    ok({
      program: 'Information Systems',
      year: 3,
      credit_limit: 30,
      earned_credits: 0,
      passed_count: 0,
      failed_count: 0,
      completed: [],
      unknown_codes: [],
    }),
  )
  api.getAccountStudies.mockImplementation(() =>
    ok({ program: 'Information Systems', year: 3, credit_limit: 30 }),
  )
})

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

/** What the screen underneath would read: the whole URL, and how it was last reached. */
function LocationProbe() {
  const location = useLocation()
  const type = useNavigationType()
  return (
    <output aria-label="Location">
      {location.pathname}
      {location.search} · {type}
    </output>
  )
}

function renderHost(entry: string) {
  return render(
    <QueryClientProvider client={client()}>
      <AuthProvider>
        <MemoryRouter initialEntries={[entry]}>
          <button type="button" data-account-trigger="">
            Your account
          </button>
          <LocationProbe />
          <ProfileDialogHost />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('ProfileDialogHost', () => {
  it('opens nothing without a panel, or with one it does not know', () => {
    const { unmount } = renderHost('/courses')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    unmount()

    renderHost('/courses?panel=billing')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('reads `settings` — the menu item and older links — as the Account pane', () => {
    renderHost('/courses?panel=settings')
    expect(screen.getByRole('tab', { name: 'Account' })).toHaveAttribute('aria-selected', 'true')
  })

  it('switching panes replaces the history entry instead of stacking one per pane', async () => {
    const user = userEvent.setup()
    renderHost('/courses?panel=profile')

    await user.click(screen.getByRole('tab', { name: 'Password' }))

    expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent(
      '/courses?panel=password · REPLACE',
    )
  })

  it('closing removes only its own parameter, and hands focus back to the account trigger', async () => {
    const user = userEvent.setup()
    renderHost('/courses?search=math&panel=profile')

    await user.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // The catalog behind the dialog keeps its filter.
    expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent(
      '/courses?search=math',
    )
    expect(screen.getByRole('button', { name: 'Your account' })).toHaveFocus()
  })

  it("Escape — the dialog's native close — closes it through the same path", () => {
    renderHost('/courses?panel=profile')
    const dialog = screen.getByRole('dialog') as HTMLDialogElement

    // Escape fires `cancel` then `close`; the polyfilled `close()` stands in for both.
    act(() => dialog.close())

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent('/courses ·')
  })
})

/** The app's real route table, rendered the way `App` does, plus a probe of where it landed. */
function App() {
  return (
    <>
      {useRoutes(routes)}
      <LocationProbe />
    </>
  )
}

describe('the old routes', () => {
  it.each([
    ['/profile', '/assistant?panel=profile'],
    ['/settings', '/assistant?panel=settings'],
  ])('%s redirects to the dialog over the assistant', async (from, landing) => {
    render(
      <QueryClientProvider client={client()}>
        <AuthProvider>
          <MemoryRouter initialEntries={[from]}>
            <App />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    )

    expect(await screen.findByRole('dialog', { name: 'Your profile and settings' })).toBeVisible()
    expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent(landing)
  })
})
