import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { useEffect, type ReactNode } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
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
import { SduSignInForm } from '@/features/auth/SduSignInForm'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { handleSduSessionExpired } from '@/features/auth/session'
import { LoginPage } from '@/pages/LoginPage'
import { routes } from '@/routes'
import { ProtectedRoute } from '@/routes/ProtectedRoute'

const FAKE_PORTAL_PW = 'fake-pw'

const api = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  getData: vi.fn(),
  getSignInMethods: vi.fn(),
  login: vi.fn(),
  sduLogin: vi.fn(),
  sduVerify: vi.fn(),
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
const methods = (sdu: boolean, platform = false) =>
  ok({
    sdu: { available: sdu },
    sdu_platform: { available: platform },
    email: { available: true },
    email_registration: { available: !sdu && !platform },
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

async function fillSdu(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/^Student number/), '220101001')
  await user.type(screen.getByLabelText(/^Portal password/), FAKE_PORTAL_PW)
  await user.click(screen.getByRole('button', { name: /Sign in with SDU/ }))
}

beforeEach(() => {
  Object.values(api).forEach((mock) => mock.mockReset())
  api.getCurrentAccount.mockResolvedValue(fail(401, 'not_authenticated'))
  api.getSignInMethods.mockResolvedValue(methods(true))
})

describe('SDU sign-in', () => {
  it('lands in the app when the portal asks for no code', async () => {
    api.sduLogin.mockResolvedValue(ok({ requires_2fa: false, account: ACCOUNT }))
    const user = userEvent.setup()
    renderLogin()

    await screen.findByLabelText(/^Student number/)
    await fillSdu(user)

    expect(await screen.findByText('Assistant page')).toBeInTheDocument()
    expect(api.sduLogin).toHaveBeenCalledWith({
      body: { student_id: '220101001', password: FAKE_PORTAL_PW },
    })
  })

  it('asks for the code, focuses it, and resends the password with the challenge', async () => {
    api.sduLogin.mockResolvedValue(ok({ requires_2fa: true, challenge_id: 'ch-1' }))
    api.sduVerify.mockResolvedValue(ok(ACCOUNT))
    const user = userEvent.setup()
    renderLogin()

    await screen.findByLabelText(/^Student number/)
    await fillSdu(user)

    expect(await screen.findByText(/We e-mailed a code to your SDU address/)).toBeInTheDocument()
    const code = screen.getByLabelText(/^Code/)
    expect(code).toHaveFocus()
    expect(code).toHaveAttribute('autocomplete', 'one-time-code')

    await user.type(code, '123456')
    await user.click(screen.getByRole('button', { name: /Verify code/ }))

    expect(await screen.findByText('Assistant page')).toBeInTheDocument()
    expect(api.sduVerify).toHaveBeenCalledWith({
      body: {
        student_id: '220101001',
        password: FAKE_PORTAL_PW,
        challenge_id: 'ch-1',
        code: '123456',
      },
    })
  })

  it('returns to step 1 with a generic error and an empty password after a wrong code', async () => {
    api.sduLogin.mockResolvedValue(ok({ requires_2fa: true, challenge_id: 'ch-1' }))
    api.sduVerify.mockResolvedValue(fail(401, 'invalid_credentials'))
    const user = userEvent.setup()
    renderLogin()

    await screen.findByLabelText(/^Student number/)
    await fillSdu(user)
    await user.type(await screen.findByLabelText(/^Code/), '000000')
    await user.click(screen.getByRole('button', { name: /Verify code/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent("That code didn't work.")
    expect(screen.getByLabelText(/^Student number/)).toHaveValue('220101001')
    expect(screen.getByLabelText(/^Portal password/)).toHaveValue('')
    expect(screen.queryByLabelText(/^Code/)).not.toBeInTheDocument()
  })

  it('"Start again" leaves the code step and clears the password', async () => {
    api.sduLogin.mockResolvedValue(ok({ requires_2fa: true, challenge_id: 'ch-1' }))
    const user = userEvent.setup()
    renderLogin()

    await screen.findByLabelText(/^Student number/)
    await fillSdu(user)
    await user.click(await screen.findByRole('button', { name: 'Start again' }))

    expect(screen.getByLabelText(/^Portal password/)).toHaveValue('')
    expect(screen.queryByLabelText(/^Code/)).not.toBeInTheDocument()
  })

  it('asks for both fields before calling the API', async () => {
    const user = userEvent.setup()
    renderLogin()

    await screen.findByLabelText(/^Student number/)
    await user.click(screen.getByRole('button', { name: /Sign in with SDU/ }))

    expect(screen.getByText('Enter your student number and portal password.')).toBeInTheDocument()
    expect(api.sduLogin).not.toHaveBeenCalled()
  })

  it('shows a busy submit while the request is in flight', async () => {
    api.sduLogin.mockReturnValue(new Promise(() => {}))
    const user = userEvent.setup()
    renderLogin()

    await screen.findByLabelText(/^Student number/)
    await fillSdu(user)

    expect(await screen.findByRole('button', { name: /Signing in/ })).toBeDisabled()
    expect(screen.getByLabelText(/^Portal password/)).toBeDisabled()
  })

  it('exposes the SDU field autocomplete hints', async () => {
    renderLogin()

    expect(await screen.findByLabelText(/^Student number/)).toHaveAttribute(
      'autocomplete',
      'username',
    )
    expect(screen.getByLabelText(/^Portal password/)).toHaveAttribute(
      'autocomplete',
      'current-password',
    )
  })

  it.each([
    [401, 'invalid_credentials', 'Incorrect student number or password.'],
    [403, 'sdu_source_disabled', 'SDU sign-in is currently unavailable.'],
    [403, 'sdu_sign_in_closed', 'SDU sign-in is currently unavailable.'],
    [409, 'local_account_exists', 'An e-mail account already uses this address.'],
    [503, 'data_unavailable', "The SDU portal isn't responding, try again."],
  ])('%i %s shows its message', async (status, code, message) => {
    api.sduLogin.mockResolvedValue(fail(status, code))
    const user = userEvent.setup()
    renderLogin()

    await screen.findByLabelText(/^Student number/)
    await fillSdu(user)

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByLabelText(/^Portal password/)).toHaveValue(
      status === 503 ? FAKE_PORTAL_PW : '',
    )
  })

  it('offers the e-mail door when an e-mail account owns the address', async () => {
    api.sduLogin.mockResolvedValue(fail(409, 'local_account_exists'))
    const user = userEvent.setup()
    renderLogin()

    await screen.findByLabelText(/^Student number/)
    await fillSdu(user)
    await user.click(await screen.findByRole('button', { name: 'Sign in with e-mail' }))

    expect(screen.getByLabelText(/^Email/)).toBeInTheDocument()
  })

  it('keeps the password only for a portal outage, and Try again resubmits it', async () => {
    api.sduLogin
      .mockResolvedValueOnce(fail(503, 'data_unavailable'))
      .mockResolvedValueOnce(ok({ requires_2fa: false, account: ACCOUNT }))
    const user = userEvent.setup()
    renderLogin()

    await screen.findByLabelText(/^Student number/)
    await fillSdu(user)
    await user.click(await screen.findByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('Assistant page')).toBeInTheDocument()
    expect(api.sduLogin).toHaveBeenCalledTimes(2)
    expect(api.sduLogin).toHaveBeenNthCalledWith(2, {
      body: { student_id: '220101001', password: FAKE_PORTAL_PW },
    })
  })

  it('empties the password and never lets it reach storage, the URL or the cache', async () => {
    api.sduLogin.mockResolvedValue(ok({ requires_2fa: false, account: ACCOUNT }))
    const user = userEvent.setup()
    // The form sits outside <Routes>, so it stays mounted through the post-login redirect.
    const { queryClient } = renderWith('/login', <SduSignInForm onUseEmail={() => {}} />)

    await user.type(await screen.findByLabelText(/^Student number/), '220101001')
    await user.type(screen.getByLabelText(/^Portal password/), FAKE_PORTAL_PW)
    await user.click(screen.getByRole('button', { name: /Sign in with SDU/ }))

    await waitFor(() => expect(screen.getByLabelText(/^Portal password/)).toHaveValue(''))
    await waitFor(() => expect(queryClient.getMutationCache().getAll()).toHaveLength(0))
    const everywhere = [
      JSON.stringify(window.localStorage),
      JSON.stringify(window.sessionStorage),
      window.location.href,
      JSON.stringify(
        queryClient
          .getQueryCache()
          .getAll()
          .map((q) => q.state),
      ),
    ].join(' ')
    expect(everywhere).not.toContain(FAKE_PORTAL_PW)
  })
})

describe('student number handling', () => {
  async function submitNumber(input: string) {
    const user = userEvent.setup()
    renderLogin()
    await user.type(await screen.findByLabelText(/^Student number/), input)
    await user.type(screen.getByLabelText(/^Portal password/), FAKE_PORTAL_PW)
    await user.click(screen.getByRole('button', { name: /Sign in with SDU/ }))
  }

  it.each([
    ['an SDU e-mail address', '240103112@stu.sdu.edu.kz'],
    ['an upper-case staff domain', '240103112@SDU.EDU.KZ'],
    ['surrounding spaces', '  240103112  '],
  ])('sends the bare number for %s', async (_label, input) => {
    api.sduLogin.mockResolvedValue(ok({ requires_2fa: true, challenge_id: 'ch-1' }))
    await submitNumber(input)

    await waitFor(() =>
      expect(api.sduLogin).toHaveBeenCalledWith({
        body: { student_id: '240103112', password: FAKE_PORTAL_PW },
      }),
    )
  })

  it('shows an inline error and sends nothing for an invalid character', async () => {
    await submitNumber('2401 03112')

    const field = screen.getByLabelText(/^Student number/)
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(field).toHaveAccessibleDescription('Enter your student number only, e.g. 240103112')
    expect(field).toHaveFocus()
    expect(api.sduLogin).not.toHaveBeenCalled()
  })

  it('shows a friendly message for a server 422, never the raw detail', async () => {
    api.sduLogin.mockResolvedValue({
      error: {
        detail: [
          {
            loc: ['body', 'student_id'],
            msg: 'String should match pattern RAW_PATTERN',
            type: 'string_pattern_mismatch',
          },
        ],
      },
      response: { ok: false, status: 422 },
    })
    await submitNumber('240103112')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Check the details and try again.')
    expect(alert).toHaveTextContent('Enter your student number only, e.g. 240103112')
    expect(alert).not.toHaveTextContent('RAW_PATTERN')
  })

  it('uses the generic message for a 422 about another field', async () => {
    api.sduLogin.mockResolvedValue({
      error: { detail: [{ loc: ['body', 'password'], msg: 'RAW_MSG', type: 'x' }] },
      response: { ok: false, status: 422 },
    })
    await submitNumber('240103112')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Check the details and try again.')
    expect(alert).not.toHaveTextContent('RAW_MSG')
  })
})

describe('when SDU sign-in is unavailable', () => {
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

    await user.type(screen.getByLabelText(/^Password/), 'correct-horse')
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

  it('shows a skeleton while the sign-in options load', () => {
    api.getSignInMethods.mockReturnValue(new Promise(() => {}))
    renderLogin()

    expect(screen.getByLabelText('Checking sign-in options')).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByLabelText(/^Student number/)).not.toBeInTheDocument()
  })
})

describe('create-account link', () => {
  it.each([
    ['SDU portal', methods(true)],
    ['SDU Platform', methods(false, true)],
  ])('is not shown while the %s door is open', async (_name, response) => {
    api.getSignInMethods.mockResolvedValue(response)
    renderLogin()

    await screen.findByRole('button', { name: 'Sign in with e-mail (demo)' })
    expect(screen.queryByRole('link', { name: 'Create an account' })).not.toBeInTheDocument()
  })

  it('is not shown, and the page still renders, when the API predates email_registration', async () => {
    api.getSignInMethods.mockResolvedValue(
      ok({
        sdu: { available: false },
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

    await screen.findByLabelText(/^Student number/)
    expect(screen.queryByLabelText(/^Email/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sign in with e-mail (demo)' }))
    await user.type(screen.getByLabelText(/^Email/), 'student@sdu.edu.kz')
    await user.type(screen.getByLabelText(/^Password/), 'correct-horse')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('Assistant page')).toBeInTheDocument()
  })
})

describe('an expired SDU session', () => {
  it('sends the student to the login page with a message', async () => {
    api.getCurrentAccount.mockResolvedValue(ok(ACCOUNT))
    api.getData.mockResolvedValue(fail(401, 'sdu_session_expired'))
    renderLogin('/data')

    expect(await screen.findByLabelText(/^Student number/)).toBeInTheDocument()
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
    api.getSignInMethods.mockResolvedValue(methods(true, true))
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: original })
  })

  it('is the primary action and navigates to the API start URL', async () => {
    const user = userEvent.setup()
    renderLogin()

    const button = await screen.findByRole('button', { name: /Sign in with SDU Platform/ })
    expect(
      screen.getByText('Uses your SDU Platform account — no portal password or code here.'),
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

  it('keeps the portal form behind a disclosure', async () => {
    const user = userEvent.setup()
    renderLogin()

    await screen.findByRole('button', { name: /Sign in with SDU Platform/ })
    expect(screen.queryByLabelText(/^Student number/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Use your SDU portal password instead' }))
    expect(screen.getByLabelText(/^Student number/)).toBeInTheDocument()
  })

  it('offers no portal form when the portal door is unavailable', async () => {
    api.getSignInMethods.mockResolvedValue(methods(false, true))
    renderLogin()

    await screen.findByRole('button', { name: /Sign in with SDU Platform/ })
    expect(
      screen.queryByRole('button', { name: 'Use your SDU portal password instead' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/^Student number/)).not.toBeInTheDocument()
  })

  it('makes the portal form primary when SDU Platform is unavailable', async () => {
    api.getSignInMethods.mockResolvedValue(methods(true, false))
    renderLogin()

    expect(await screen.findByLabelText(/^Student number/)).toBeEnabled()
    expect(
      screen.queryByRole('button', { name: /Sign in with SDU Platform/ }),
    ).not.toBeInTheDocument()
  })

  it.each([
    ['sdu_platform_denied', 'You cancelled sign-in on SDU Platform.'],
    ['sdu_platform_failed', "SDU Platform sign-in didn't work, try again."],
    ['sdu_platform_state_invalid', 'That sign-in link expired, start again.'],
    ['sdu_platform_unavailable', 'SDU Platform is currently unavailable.'],
    ['sdu_sign_in_closed', 'SDU sign-in is currently unavailable.'],
    ['sdu_source_disabled', 'SDU sign-in is currently unavailable.'],
    ['local_account_exists', 'An e-mail account already uses this address.'],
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
