import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { AccountRead, StudentProfileRead, StudentStudiesRead } from '@/api/generated'
import { AccountMenu } from '@/components/AccountMenu'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { useAuth } from '@/features/auth/useAuth'
import { useLogout } from '@/features/auth/useLogout'
import { LoginPage } from '@/pages/LoginPage'
import { ProtectedRoute } from '@/routes/ProtectedRoute'

const api = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  getSignInMethods: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  getAccountStudies: vi.fn(),
  getStudentProfile: vi.fn(),
  updateAccountName: vi.fn(),
  updateAccountEmail: vi.fn(),
  updateAccountStudies: vi.fn(),
}))

vi.mock('@/api/generated', () => api)

const FAKE_PASSWORD = 'FAKE_password_1'

/** Two students on one shared machine. Everything the server returns depends on who is signed in. */
const A: AccountRead = {
  id: 'acc-a',
  email: 'a.student@sdu.edu.kz',
  created_at: '2026-01-01T00:00:00Z',
  first_name: 'Aigerim',
  last_name: null,
  profile_source: 'bytan',
  profile_editable: true,
}
const B: AccountRead = {
  id: 'acc-b',
  email: 'b.student@sdu.edu.kz',
  created_at: '2026-02-01T00:00:00Z',
  first_name: null,
  last_name: null,
  profile_source: 'bytan',
  profile_editable: true,
}
function studiesOf(account: AccountRead): StudentStudiesRead {
  return account.id === A.id
    ? { program: 'Information Systems', year: 3, credit_limit: 30 }
    : { program: 'Mathematics', year: 1, credit_limit: 30 }
}

let signedIn: AccountRead | null

function ok<T>(data: T, status = 200) {
  return Promise.resolve({ data, response: { ok: true, status } })
}

function notAuthenticated() {
  return Promise.resolve({
    error: { error: { code: 'not_authenticated', message: 'Authentication required.' } },
    response: { ok: false, status: 401 },
  })
}

function profileOf(account: AccountRead): StudentProfileRead {
  const { program, year, credit_limit } = studiesOf(account)
  return {
    program,
    year,
    credit_limit,
    earned_credits: 0,
    passed_count: 0,
    failed_count: 0,
    completed: [],
    unknown_codes: [],
  }
}

/** The account menu wired to the real logout, as the app shells wire it. */
function Menu() {
  const { account } = useAuth()
  const logout = useLogout()
  return account ? (
    <AccountMenu
      trigger="navbar"
      email={account.email}
      createdAt={account.created_at}
      onLogout={() => logout.mutate()}
      isLoggingOut={logout.isPending}
    />
  ) : null
}

function LoginRoute() {
  const location = useLocation()
  return (
    <>
      <LoginPage />
      <p>Login search: {location.search}</p>
    </>
  )
}

function renderApp(initialEntry: string) {
  const user = userEvent.setup()
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/login" element={<LoginRoute />} />
            {/* `ProtectedRoute` mounts the profile dialog itself, from `?panel=`. */}
            <Route element={<ProtectedRoute />}>
              <Route path="/" element={<Menu />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
  return user
}

async function openMenuItem(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('button', { name: /Your account/ }))
  await user.click(screen.getByRole('menuitem', { name }))
}

async function logIn(user: ReturnType<typeof userEvent.setup>, account: AccountRead) {
  await screen.findByRole('heading', { name: 'Log in to BYTAN' })
  api.login.mockImplementation(() => {
    signedIn = account
    return ok(account)
  })
  await user.type(await screen.findByLabelText(/^Email/), account.email)
  await user.type(screen.getByLabelText(/^Password/), FAKE_PASSWORD)
  await user.click(screen.getByRole('button', { name: 'Log in' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  signedIn = A
  api.getSignInMethods.mockImplementation(() =>
    ok({
      sdu_platform: { available: false },
      email: { available: true },
      email_registration: { available: true },
    }),
  )
  api.getCurrentAccount.mockImplementation(() => (signedIn ? ok(signedIn) : notAuthenticated()))
  api.logout.mockImplementation(() => {
    signedIn = null
    return ok(null, 204)
  })
  api.getAccountStudies.mockImplementation(() =>
    signedIn ? ok(studiesOf(signedIn)) : notAuthenticated(),
  )
  api.getStudentProfile.mockImplementation(() =>
    signedIn ? ok(profileOf(signedIn)) : notAuthenticated(),
  )
})

describe('switching accounts on one machine', () => {
  it("after A logs out and B logs in, B never sees A's profile, studies or name", async () => {
    const user = renderApp('/?panel=profile')

    // A fills the cache: the profile (10-minute staleTime) and, in settings, the studies.
    expect(await screen.findByText('Information Systems')).toBeInTheDocument()
    await openMenuItem(user, 'Settings')
    expect(await screen.findByLabelText('First name')).toHaveValue('Aigerim')
    await user.click(screen.getByRole('tab', { name: 'Studies' }))
    const studiesA = within(await screen.findByRole('region', { name: 'Studies' }))
    expect(await studiesA.findByLabelText('Program')).toHaveValue('Information Systems')

    await openMenuItem(user, 'Log out')
    await logIn(user, B)

    // Back on the Studies pane (the ?next= target) as B: every value is B's, fetched as B.
    const studiesB = within(await screen.findByRole('region', { name: 'Studies' }))
    expect(await studiesB.findByLabelText('Program')).toHaveValue('Mathematics')
    expect(studiesB.getByLabelText('Year of study')).toHaveValue(1)
    expect(screen.queryByDisplayValue('Information Systems')).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Account' }))
    expect(await screen.findByLabelText('First name')).toHaveValue('')
    expect(screen.getByLabelText('New email')).toHaveValue(B.email)

    await openMenuItem(user, 'Profile')
    expect(await screen.findByText('Mathematics')).toBeInTheDocument()
    expect(screen.queryByText('Information Systems')).not.toBeInTheDocument()
  })

  it('a save rejected as not_authenticated sends the student to log in, and back to settings', async () => {
    api.updateAccountName.mockImplementation(() => {
      signedIn = null
      return notAuthenticated()
    })
    const user = renderApp('/?panel=settings')
    const name = within(await screen.findByRole('region', { name: 'Name' }))

    await user.clear(name.getByLabelText('First name'))
    await user.type(name.getByLabelText('First name'), 'Aika')
    await user.click(name.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('heading', { name: 'Log in to BYTAN' })).toBeInTheDocument()
    expect(screen.getByText('Login search: ?next=%2F%3Fpanel%3Dsettings')).toBeInTheDocument()
    expect(screen.queryByText('Authentication required.')).not.toBeInTheDocument()

    await logIn(user, A)
    expect(await screen.findByRole('tab', { name: 'Account' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(await screen.findByRole('region', { name: 'Name' })).toBeInTheDocument()
  })
})
