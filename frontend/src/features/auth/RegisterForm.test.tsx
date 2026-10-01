import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '@/features/auth/AuthProvider'
import { RegisterForm } from '@/features/auth/RegisterForm'

const { registerAccount, getCurrentAccount } = vi.hoisted(() => ({
  registerAccount: vi.fn(),
  getCurrentAccount: vi.fn(),
}))

vi.mock('@/api/generated', () => ({ registerAccount, getCurrentAccount }))

const FAKE_EMAIL = 'student@sdu.edu.kz'
const FAKE_PW = 'fake-pw-123'
const ACCOUNT = { id: '1', email: FAKE_EMAIL, created_at: '2026-01-01T00:00:00Z' }

const fail = (status: number, error: unknown) => ({ error, response: { ok: false, status } })
const envelope = (code: string, extra: object = {}) => ({
  error: { code, message: `server says ${code}`, ...extra },
})

function Where() {
  const location = useLocation()
  return <span data-testid="where">{location.pathname + location.search}</span>
}

function renderForm() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/register']}>
          <Where />
          <Routes>
            <Route path="/register" element={<RegisterForm />} />
            <Route path="/login" element={<div>Login page</div>} />
            <Route path="/" element={<div>Assistant page</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

async function fillAndSubmit(
  user: ReturnType<typeof userEvent.setup>,
  email = FAKE_EMAIL,
  password = FAKE_PW,
) {
  await user.type(screen.getByLabelText(/^Email/), email)
  await user.type(screen.getByLabelText(/^Password/), password)
  await user.click(screen.getByRole('button', { name: 'Create account' }))
}

beforeEach(() => {
  registerAccount.mockReset()
  getCurrentAccount.mockReset()
  getCurrentAccount.mockResolvedValue(fail(401, envelope('not_authenticated')))
  localStorage.clear()
  sessionStorage.clear()
})

describe('RegisterForm', () => {
  it('renders empty fields and an enabled submit button', () => {
    renderForm()

    expect(screen.getByLabelText(/^Email/)).toHaveValue('')
    expect(screen.getByLabelText(/^Password/)).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Create account' })).toBeEnabled()
  })

  it('creates the account, starts the session without a login call and lands on /', async () => {
    registerAccount.mockResolvedValue({ data: ACCOUNT, response: { ok: true, status: 201 } })
    const user = userEvent.setup()
    renderForm()

    await fillAndSubmit(user)

    expect(await screen.findByText('Assistant page')).toBeInTheDocument()
    expect(registerAccount).toHaveBeenCalledWith({ body: { email: FAKE_EMAIL, password: FAKE_PW } })
  })

  it('never puts the password in storage or the URL', async () => {
    registerAccount.mockResolvedValue({ data: ACCOUNT, response: { ok: true, status: 201 } })
    const user = userEvent.setup()
    renderForm()

    await fillAndSubmit(user)
    await screen.findByText('Assistant page')

    expect(screen.getByTestId('where')).not.toHaveTextContent(FAKE_PW)
    expect(JSON.stringify({ ...localStorage })).not.toContain(FAKE_PW)
    expect(JSON.stringify({ ...sessionStorage })).not.toContain(FAKE_PW)
  })

  it('409: says the account exists and links to log in', async () => {
    registerAccount.mockResolvedValue(fail(409, envelope('email_already_registered')))
    const user = userEvent.setup()
    renderForm()

    await fillAndSubmit(user)

    expect(
      await screen.findByText(/An account with this e-mail already exists\./),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Log in instead' })).toHaveAttribute('href', '/login')
    expect(screen.queryByText('Assistant page')).not.toBeInTheDocument()
  })

  it('400: shows the server message next to the e-mail field, never raw JSON', async () => {
    registerAccount.mockResolvedValue(
      fail(400, envelope('validation_error', { details: { field: 'email' } })),
    )
    const user = userEvent.setup()
    renderForm()

    await fillAndSubmit(user)

    expect(await screen.findByText('server says validation_error')).toBeInTheDocument()
    expect(screen.getByLabelText(/^Email/)).toHaveAttribute('aria-invalid', 'true')
    expect(document.body).not.toHaveTextContent('{')
  })

  it('422: maps FastAPI field errors onto the password field', async () => {
    registerAccount.mockResolvedValue(
      fail(422, {
        detail: [
          {
            loc: ['body', 'password'],
            msg: 'String should have at least 8 characters',
            type: 'string_too_short',
          },
        ],
      }),
    )
    const user = userEvent.setup()
    renderForm()

    await fillAndSubmit(user)

    expect(await screen.findByText(/at least 8 characters/)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Password/)).toHaveAttribute('aria-invalid', 'true')
    expect(document.body).not.toHaveTextContent('{')
  })

  it('403: says registration is closed and links to log in', async () => {
    registerAccount.mockResolvedValue(fail(403, envelope('registration_closed')))
    const user = userEvent.setup()
    renderForm()

    await fillAndSubmit(user)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Registration is closed on this deployment')
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
  })

  it('503: shows a generic message with a retry', async () => {
    registerAccount.mockResolvedValueOnce(fail(503, envelope('service_unavailable')))
    const user = userEvent.setup()
    renderForm()

    await fillAndSubmit(user)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not create your account')
    expect(alert).toHaveTextContent('Something went wrong. Try again.')

    registerAccount.mockResolvedValue({ data: ACCOUNT, response: { ok: true, status: 201 } })
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Assistant page')).toBeInTheDocument()
  })

  it('blocks submit and shows both errors for empty fields', async () => {
    const user = userEvent.setup()
    renderForm()

    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText('Enter your email.')).toBeInTheDocument()
    expect(screen.getByText('Enter a password.')).toBeInTheDocument()
    expect(registerAccount).not.toHaveBeenCalled()
    expect(screen.getByLabelText(/^Email/)).toHaveFocus()
  })

  it('rejects an e-mail outside the SDU domain', async () => {
    const user = userEvent.setup()
    renderForm()

    await fillAndSubmit(user, 'student@example.com')

    expect(await screen.findByText('Use an @sdu.edu.kz email address.')).toBeInTheDocument()
    expect(registerAccount).not.toHaveBeenCalled()
  })

  it('rejects a password under 8 and over 128 characters', async () => {
    const user = userEvent.setup()
    renderForm()

    await fillAndSubmit(user, FAKE_EMAIL, 'short')
    expect(await screen.findByText('Password must be at least 8 characters.')).toBeInTheDocument()

    await user.clear(screen.getByLabelText(/^Password/))
    await user.click(screen.getByLabelText(/^Password/))
    await user.paste('x'.repeat(129))
    expect(await screen.findByText('Password must be at most 128 characters.')).toBeInTheDocument()
    expect(registerAccount).not.toHaveBeenCalled()
  })

  it('disables the fields and announces busy while submitting', async () => {
    registerAccount.mockReturnValue(new Promise(() => {}))
    const user = userEvent.setup()
    renderForm()

    await fillAndSubmit(user)

    const submit = await screen.findByRole('button', { name: 'Creating account…' })
    expect(submit).toBeDisabled()
    expect(screen.getByLabelText(/^Email/)).toBeDisabled()
    expect(screen.getByLabelText(/^Password/)).toBeDisabled()
  })
})
