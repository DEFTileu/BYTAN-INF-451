import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { useEffect, type ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  MemoryRouter,
  Route,
  Routes,
  useNavigate,
  useRoutes,
  type NavigateFunction,
} from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { apiUrl, unwrap } from '@/api/client'
import { createQueryClient } from '@/api/queryClient'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { handleSduSessionExpired } from '@/features/auth/session'
import { LoginPage } from '@/pages/LoginPage'
import { routes } from '@/routes'
import { ProtectedRoute } from '@/routes/ProtectedRoute'

const FAKE_PASSWORD = 'fake-pw'

const api = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  getData: vi.fn(),
  getSignInMethods: vi.fn(),
  login: vi.fn(),
}))

vi.mock('@/api/generated', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}))

const ACCOUNT = { id: '1', email: '220101001@stu.sdu.edu.kz', created_at: '2026-01-01T00:00:00Z' }

const ok = (data: unknown) => ({ data, response: { ok: true, status: 200 } })
const fail = (status: number, code: string) => ({
  error: { error: { code, message: `server says ${code}` } },
  response: { ok: false, status },
})
const methods = (platform: boolean) =>
  ok({
    sdu_platform: { available: platform },
    email: { available: true },
    email_registration: { available: !platform },
  })

// jsdom's AbortSignal is not undici's, so a data router cannot navigate here; MemoryRouter can.
let navigateRef: NavigateFunction | undefined

function Shell({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  useEffect(() => {
    navigateRef = navigate
  }, [navigate])
  return children
}

function renderWith(initialEntry: string, tree: ReactNode) {
  const queryClient = createQueryClient((reason) =>
    handleSduSessionExpired((to, options) => navigateRef?.(to, options), queryClient, reason),
  )
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={[initialEntry]}>
            <Shell>{tree}</Shell>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    ),
  }
}

function renderLogin(initialEntry = '/login') {
  return renderWith(
    initialEntry,
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<div>Assistant page</div>} />
      <Route element={<ProtectedRoute />}>
        <Route path="/data" element={<DataPage />} />
      </Route>
    </Routes>,
  )
}

function AppRoutes() {
  return useRoutes(routes)
}

function DataPage() {
  const query = useQuery({ queryKey: ['data'], queryFn: () => unwrap(api.getData()), retry: false })
  return <div>{query.isPending ? 'Loading data' : 'Data page'}</div>
}

beforeEach(() => {
  Object.values(api).forEach((mock) => mock.mockReset())
  api.getCurrentAccount.mockResolvedValue(fail(401, 'not_authenticated'))
  api.getSignInMethods.mockResolvedValue(methods(true))
})

describe('when SDU Platform sign-in is unavailable', () => {
  it('shows only the e-mail form, with nothing SDU-related, and signs in', async () => {
    api.getSignInMethods.mockResolvedValue(methods(false))
    api.login.mockResolvedValue(ok(ACCOUNT))
    const user = userEvent.setup()
    renderLogin()

    await user.type(await screen.findByLabelText(/^Email/), 'student@sdu.edu.kz')
    expect(screen.queryByLabelText(/^Student number/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /SDU/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/isn't available on this deployment/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /e-mail \(demo\)/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Use your SDU portal/)).not.toBeInTheDocument()

    await user.type(screen.getByLabelText(/^Password/), FAKE_PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('Assistant page')).toBeInTheDocument()
  })

  it('offers account creation under the e-mail form', async () => {
    api.getSignInMethods.mockResolvedValue(methods(false))
    renderLogin()

    await screen.findByLabelText(/^Email/)
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register',
    )
  })

  it('still explains a ?reason= when no SDU door is open', async () => {
    api.getSignInMethods.mockResolvedValue(methods(false))
    renderLogin('/login?reason=sdu_source_disabled')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'SDU sign-in is currently unavailable.',
    )
    expect(await screen.findByLabelText(/^Email/)).toBeInTheDocument()
    expect(screen.queryByLabelText(/^Student number/)).not.toBeInTheDocument()
  })

  it.each([true, false])(
    'never asks for a student number or an SDU password (platform available: %s)',
    async (platform) => {
      api.getSignInMethods.mockResolvedValue(methods(platform))
      renderLogin()
      await screen.findByRole('button', { name: /e-mail|Log in/i })
      expect(screen.queryByLabelText(/student number|student id/i)).not.toBeInTheDocument()
      expect(screen.queryByLabelText(/portal password|SDU password/i)).not.toBeInTheDocument()
    },
  )

  it('shows a skeleton while the sign-in options load', () => {
    api.getSignInMethods.mockReturnValue(new Promise(() => {}))
    renderLogin()

    expect(screen.getByLabelText('Checking sign-in options')).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByLabelText(/^Student number/)).not.toBeInTheDocument()
  })
})

describe('create-account link', () => {
  it('is not shown while SDU Platform sign-in is open', async () => {
    api.getSignInMethods.mockResolvedValue(methods(true))
    renderLogin()

    await screen.findByRole('button', { name: 'Sign in with e-mail (demo)' })
    expect(screen.queryByRole('link', { name: 'Create an account' })).not.toBeInTheDocument()
  })

  it('is not shown, and the page still renders, when the API predates email_registration', async () => {
    api.getSignInMethods.mockResolvedValue(
      ok({
        sdu_platform: { available: false },
        email: { available: true },
      }),
    )
    renderLogin()

    expect(await screen.findByLabelText(/^Email/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Create an account' })).not.toBeInTheDocument()
  })
})

describe('/register route', () => {
  it('redirects to /login when registration is unavailable', async () => {
    api.getSignInMethods.mockResolvedValue(methods(true))
    renderWith('/register', <AppRoutes />)

    expect(await screen.findByText('Log in to BYTAN')).toBeInTheDocument()
    expect(screen.queryByLabelText(/^Password/)).not.toBeInTheDocument()
  })

  it('shows the form when no SDU door is open', async () => {
    api.getSignInMethods.mockResolvedValue(methods(false))
    renderWith('/register', <AppRoutes />)

    expect(await screen.findByRole('button', { name: 'Create account' })).toBeInTheDocument()
    expect(screen.getByText('Create your BYTAN account')).toBeInTheDocument()
  })

  it('shows the auth skeleton while the options load', () => {
    api.getSignInMethods.mockReturnValue(new Promise(() => {}))
    renderWith('/register', <AppRoutes />)

    expect(screen.getByLabelText('Checking sign-in options')).toHaveAttribute('aria-busy', 'true')
  })

  it('redirects a signed-in student to /', async () => {
    api.getSignInMethods.mockResolvedValue(methods(false))
    api.getCurrentAccount.mockResolvedValue(ok(ACCOUNT))
    renderWith('/register', <AppRoutes />)

    expect(await screen.findByRole('button', { name: /^Your account/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create account' })).not.toBeInTheDocument()
  })
})

describe('e-mail demo door', () => {
  it('is collapsed by default and still signs an existing account in', async () => {
    api.login.mockResolvedValue(ok(ACCOUNT))
    const user = userEvent.setup()
    renderLogin()

    await screen.findByRole('button', { name: /Sign in with SDU Platform/ })
    expect(screen.queryByLabelText(/^Email/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sign in with e-mail (demo)' }))
    await user.type(screen.getByLabelText(/^Email/), 'student@sdu.edu.kz')
    await user.type(screen.getByLabelText(/^Password/), FAKE_PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('Assistant page')).toBeInTheDocument()
  })
})

describe('an expired SDU session', () => {
  it('sends the student to the login page with a message', async () => {
    api.getCurrentAccount.mockResolvedValue(ok(ACCOUNT))
    api.getData.mockResolvedValue(fail(401, 'sdu_session_expired'))
    renderLogin('/data')

    expect(
      await screen.findByRole('button', { name: /Sign in with SDU Platform/ }),
    ).toBeInTheDocument()
    expect(screen.getByText('Your SDU session expired, sign in again.')).toBeInTheDocument()
  })

  it('leaves a plain not_authenticated 401 to the ordinary redirect, without the message', async () => {
    api.getCurrentAccount.mockResolvedValue(ok(ACCOUNT))
    api.getData.mockResolvedValue(fail(401, 'not_authenticated'))
    renderLogin('/data')

    expect(await screen.findByText('Data page')).toBeInTheDocument()
    expect(screen.queryByText('Your SDU session expired, sign in again.')).not.toBeInTheDocument()
  })
})

describe('SDU data switched off under a signed-in student', () => {
  it('sends the student to the login page with the unavailable message', async () => {
    api.getCurrentAccount.mockResolvedValue(ok(ACCOUNT))
    api.getData.mockResolvedValue(fail(403, 'sdu_source_disabled'))
    renderLogin('/data')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'SDU sign-in is currently unavailable.',
    )
  })

  it('leaves any other 403 alone', async () => {
    api.getCurrentAccount.mockResolvedValue(ok(ACCOUNT))
    api.getData.mockResolvedValue(fail(403, 'admin_required'))
    renderLogin('/data')

    expect(await screen.findByText('Data page')).toBeInTheDocument()
    expect(screen.queryByText('SDU sign-in is currently unavailable.')).not.toBeInTheDocument()
  })
})

describe('SDU Platform sign-in', () => {
  const assign = vi.fn()
  const original = window.location

  beforeEach(() => {
    assign.mockReset()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...original, assign },
    })
    api.getSignInMethods.mockResolvedValue(methods(true))
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: original })
  })

  it('is the primary action and navigates to the API start URL', async () => {
    const user = userEvent.setup()
    renderLogin()

    const button = await screen.findByRole('button', { name: /Sign in with SDU Platform/ })
    expect(
      screen.getByText('You sign in on SDU Platform; BYTAN never sees your SDU password.'),
    ).toBeInTheDocument()
    await user.click(button)

    expect(assign).toHaveBeenCalledWith(apiUrl('/api/v1/auth/sdu-platform/start'))
  })

  it('shows a pending state while navigating', async () => {
    const user = userEvent.setup()
    renderLogin()

    await user.click(await screen.findByRole('button', { name: /Sign in with SDU Platform/ }))

    const pending = screen.getByRole('button', { name: /Redirecting to SDU Platform/ })
    expect(pending).toBeDisabled()
    expect(pending).toHaveAttribute('aria-busy', 'true')
  })

  it.each([
    ['sdu_platform_denied', 'You cancelled sign-in on SDU Platform.'],
    ['sdu_platform_failed', "SDU Platform sign-in didn't work, try again."],
    ['sdu_platform_state_invalid', 'That sign-in link expired, start again.'],
    ['sdu_platform_unavailable', 'SDU Platform is currently unavailable.'],
    ['sdu_sign_in_closed', 'SDU sign-in is currently unavailable.'],
    ['sdu_source_disabled', 'SDU sign-in is currently unavailable.'],
    ['local_account_exists', 'An e-mail account already uses this address.'],
    ['sdu_email_conflict', 'Another SDU account in BYTAN already uses your SDU e-mail.'],
  ])('explains ?reason=%s', async (code, message) => {
    renderLogin(`/login?reason=${code}`)

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })

  it('offers the e-mail door from the local_account_exists reason', async () => {
    const user = userEvent.setup()
    renderLogin('/login?reason=local_account_exists')

    await user.click(await screen.findByRole('button', { name: 'Sign in with e-mail' }))

    expect(screen.getByLabelText(/^Email/)).toBeInTheDocument()
  })

  it('shows no message for an unknown reason', async () => {
    renderLogin('/login?reason=whatever')

    await screen.findByRole('button', { name: /Sign in with SDU Platform/ })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
