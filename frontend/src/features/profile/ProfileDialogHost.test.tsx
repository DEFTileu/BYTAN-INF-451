import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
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
  getAdminSettings: vi.fn(),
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
      profile_source: 'bytan',
      profile_editable: true,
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

function signInAs(isAdmin: boolean) {
  api.getCurrentAccount.mockImplementation(() =>
    ok({
      id: '1',
      email: 'student@sdu.edu.kz',
      created_at: '2026-01-01T00:00:00Z',
      first_name: null,
      last_name: null,
      profile_source: 'bytan',
      profile_editable: true,
      is_admin: isAdmin,
    }),
  )
}

describe('ProfileDialogHost', () => {
  it('opens the Admin pane for an admin', async () => {
    signInAs(true)
    api.getAdminSettings.mockImplementation(() =>
      ok({ sdu_sign_in_open: false, data_source: 'live', sdu_key_configured: true }),
    )
    renderHost('/?panel=admin')

    expect(await screen.findByRole('tab', { name: 'Admin' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(await screen.findByRole('switch', { name: /SDU sign-in open/ })).toBeInTheDocument()
  })

  it('ignores ?panel=admin for a non-admin: no dialog, no admin request', async () => {
    signInAs(false)
    renderHost('/?panel=admin')

    await waitFor(() => expect(api.getCurrentAccount).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.getAdminSettings).not.toHaveBeenCalled()
  })

  it('does not offer the Admin tab to a non-admin', async () => {
    signInAs(false)
    renderHost('/?panel=profile')

    expect(await screen.findByRole('tab', { name: 'Profile' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Admin' })).not.toBeInTheDocument()
  })

  it('opens nothing without a panel, or with one it does not know', () => {
    const { unmount } = renderHost('/')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    unmount()

    renderHost('/?panel=billing')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('reads `settings` — the menu item and older links — as the Account pane', () => {
    renderHost('/?panel=settings')
    expect(screen.getByRole('tab', { name: 'Account' })).toHaveAttribute('aria-selected', 'true')
  })

  it('switching panes replaces the history entry instead of stacking one per pane', async () => {
    const user = userEvent.setup()
    renderHost('/?panel=profile')

    await user.click(screen.getByRole('tab', { name: 'Studies' }))

    expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent(
      '/?panel=studies · REPLACE',
    )
  })

  it('direct SDU Studies entry uses the profile query and never requests account studies', async () => {
    signInAs(false)
    api.getCurrentAccount.mockImplementation(() =>
      ok({
        id: '1',
        email: 'student@sdu.edu.kz',
        created_at: '2026-01-01T00:00:00Z',
        first_name: null,
        last_name: null,
        profile_source: 'sdu_platform',
        profile_editable: false,
      }),
    )
    renderHost('/?panel=studies')

    expect(await screen.findByText('Information Systems')).toBeInTheDocument()
    expect(api.getStudentProfile).toHaveBeenCalledTimes(1)
    expect(api.getAccountStudies).not.toHaveBeenCalled()
  })

  it('direct SDU Studies entry announces profile loading', async () => {
    api.getCurrentAccount.mockImplementation(() =>
      ok({
        id: '1',
        email: 'student@sdu.edu.kz',
        created_at: '2026-01-01T00:00:00Z',
        first_name: null,
        last_name: null,
        profile_source: 'sdu_platform',
        profile_editable: false,
      }),
    )
    api.getStudentProfile.mockImplementation(() => new Promise(() => {}))
    renderHost('/?panel=studies')

    expect(await screen.findByText('Loading your program and year')).toHaveAttribute(
      'role',
      'status',
    )
    expect(api.getAccountStudies).not.toHaveBeenCalled()
  })

  it('switching from SDU Profile to Studies reuses the fresh profile query', async () => {
    const user = userEvent.setup()
    api.getCurrentAccount.mockImplementation(() =>
      ok({
        id: '1',
        email: 'student@sdu.edu.kz',
        created_at: '2026-01-01T00:00:00Z',
        first_name: null,
        last_name: null,
        profile_source: 'sdu_platform',
        profile_editable: false,
      }),
    )
    renderHost('/?panel=profile')

    expect(await screen.findByText('Information Systems')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Studies' }))
    expect(await screen.findByText('Year of study')).toBeInTheDocument()
    expect(screen.queryByText('30 credits per semester')).not.toBeInTheDocument()
    expect(api.getStudentProfile).toHaveBeenCalledTimes(1)
    expect(api.getAccountStudies).not.toHaveBeenCalled()
  })

  it('closing removes only its own parameter, and hands focus back to the account trigger', async () => {
    const user = userEvent.setup()
    renderHost('/?search=math&panel=profile')

    await user.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // The screen behind the dialog keeps its query.
    expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent('/?search=math')
    expect(screen.getByRole('button', { name: 'Your account' })).toHaveFocus()
  })

  it("Escape — the dialog's native close — closes it through the same path", () => {
    renderHost('/?panel=profile')
    const dialog = screen.getByRole('dialog') as HTMLDialogElement

    // Escape fires `cancel` then `close`; the polyfilled `close()` stands in for both.
    act(() => dialog.close())

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent('/ ·')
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
    ['/profile', '/?panel=profile'],
    ['/settings', '/?panel=settings'],
    ['/admin', '/?panel=admin'],
    ['/assistant', '/ ·'],
    ['/assistant?panel=profile', '/?panel=profile'],
  ])('%s lands on %s over the assistant', async (from, landing) => {
    signInAs(true)
    api.getAdminSettings.mockImplementation(() =>
      ok({ sdu_sign_in_open: false, data_source: 'live', sdu_key_configured: true }),
    )
    render(
      <QueryClientProvider client={client()}>
        <AuthProvider>
          <MemoryRouter initialEntries={[from]}>
            <App />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    )

    expect(await screen.findByRole('region', { name: 'Registration assistant' })).toBeVisible()
    expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent(landing)
    expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent('REPLACE')
  })

  it('shows the assistant at / for a signed-in student, and not-found for an unknown path', async () => {
    signInAs(false)
    const { unmount } = render(
      <QueryClientProvider client={client()}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/']}>
            <App />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    )
    expect(await screen.findByRole('region', { name: 'Registration assistant' })).toBeVisible()
    unmount()

    render(
      <QueryClientProvider client={client()}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/nowhere']}>
            <App />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    )
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeVisible()
  })

  it('sends an anonymous visitor at / to login with next=/', async () => {
    api.getCurrentAccount.mockImplementation(() =>
      Promise.resolve({
        error: { error: { code: 'not_authenticated', message: 'No.' } },
        response: { ok: false, status: 401 },
      }),
    )
    render(
      <QueryClientProvider client={client()}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/']}>
            <App />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    )
    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent('/login?next=%2F'),
    )
  })
})
