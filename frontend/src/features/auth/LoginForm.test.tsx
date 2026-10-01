import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '@/features/auth/AuthProvider'
import { LoginForm } from '@/features/auth/LoginForm'

const { login, getCurrentAccount } = vi.hoisted(() => ({
  login: vi.fn(),
  getCurrentAccount: vi.fn(),
}))

vi.mock('@/api/generated', () => ({ login, getCurrentAccount }))

function renderForm(initialEntry = '/login') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/login" element={<LoginForm />} />
            <Route path="/" element={<div>Assistant page</div>} />
            <Route path="/timetables/42" element={<div>Timetable 42 page</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

async function fillForm(user: ReturnType<typeof userEvent.setup>, password = 'correct-horse') {
  await user.type(screen.getByLabelText(/^Email/), 'student@sdu.edu.kz')
  await user.type(screen.getByLabelText(/^Password/), password)
}

function mockAccount() {
  return { id: '1', email: 'student@sdu.edu.kz', created_at: '2026-01-01T00:00:00Z' }
}

function mockInvalidCredentials() {
  login.mockResolvedValue({
    error: { error: { code: 'invalid_credentials', message: 'Incorrect email or password.' } },
    response: { ok: false, status: 401 },
  })
}

beforeEach(() => {
  login.mockReset()
  getCurrentAccount.mockReset()
  // The boot session check that `AuthProvider` fires on mount — every scenario here is an
  // anonymous visitor arriving at `/login`, so it resolves logged-out by default.
  getCurrentAccount.mockResolvedValue({
    error: { error: { code: 'not_authenticated', message: 'Not authenticated.' } },
    response: { ok: false, status: 401 },
  })
})

describe('LoginForm', () => {
  it('default: renders empty fields, no alert, and an enabled submit button', () => {
    renderForm()

    expect(screen.getByLabelText(/^Email/)).toHaveValue('')
    expect(screen.getByLabelText(/^Password/)).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('QA scenario 1: navigates to the default authenticated route on success (no next)', async () => {
    login.mockResolvedValue({ data: mockAccount(), response: { ok: true, status: 200 } })
    const user = userEvent.setup()
    renderForm('/login')

    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('Assistant page')).toBeInTheDocument()
    expect(login).toHaveBeenCalledWith({
      body: { email: 'student@sdu.edu.kz', password: 'correct-horse' },
    })
  })

  it('redirect-back: navigates to the next target after a successful login', async () => {
    login.mockResolvedValue({ data: mockAccount(), response: { ok: true, status: 200 } })
    const user = userEvent.setup()
    renderForm('/login?next=%2Ftimetables%2F42')

    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('Timetable 42 page')).toBeInTheDocument()
  })

  it('open-redirect guard: an absolute-URL next is refused, falls back to the default route', async () => {
    login.mockResolvedValue({ data: mockAccount(), response: { ok: true, status: 200 } })
    const user = userEvent.setup()
    renderForm('/login?next=https%3A%2F%2Fevil.example')

    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('Assistant page')).toBeInTheDocument()
  })

  it('QA scenario 2: a 401 shows the generic message and stays on the page', async () => {
    mockInvalidCredentials()
    const user = userEvent.setup()
    renderForm()

    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Incorrect email or password.')
    expect(screen.queryByText('Assistant page')).not.toBeInTheDocument()
  })

  it('renders the identical generic message for an unknown email and for a wrong password', async () => {
    // The backend gives both causes the same `invalid_credentials` code and message — the
    // frontend must never branch on which one it was.
    mockInvalidCredentials()
    const user = userEvent.setup()
    const first = renderForm()
    await fillForm(user, 'whatever-password')
    await user.click(first.getByRole('button', { name: 'Log in' }))
    const unknownEmailAlert = await first.findByRole('alert')
    const unknownEmailText = unknownEmailAlert.textContent
    first.unmount()

    mockInvalidCredentials()
    const second = renderForm()
    await fillForm(user, 'a-different-wrong-password')
    await user.click(second.getByRole('button', { name: 'Log in' }))
    const wrongPasswordAlert = await second.findByRole('alert')

    expect(wrongPasswordAlert.textContent).toBe(unknownEmailText)
  })

  it('the generic-credentials alert has no retry action', async () => {
    mockInvalidCredentials()
    const user = userEvent.setup()
    renderForm()

    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    await screen.findByRole('alert')
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('validation: blocks submit and shows per-field presence errors for empty fields', async () => {
    const user = userEvent.setup()
    renderForm()

    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('Enter your email.')).toBeInTheDocument()
    expect(screen.getByText('Enter your password.')).toBeInTheDocument()
    expect(login).not.toHaveBeenCalled()
    expect(screen.getByLabelText(/^Email/)).toHaveFocus()
  })

  it('validation: rejects an email outside the SDU domain before login', async () => {
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByLabelText(/^Email/), 'student@example.com')
    await user.type(screen.getByLabelText(/^Password/), 'correct-horse')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('Use an @sdu.edu.kz email address.')).toBeInTheDocument()
    expect(login).not.toHaveBeenCalled()
  })

  it('submitting: disables the fields and the submit button, and announces busy', async () => {
    let resolveLogin!: (value: unknown) => void
    login.mockReturnValue(
      new Promise((resolve) => {
        resolveLogin = resolve
      }),
    )
    const user = userEvent.setup()
    renderForm()

    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    const submitButton = await screen.findByRole('button', { name: 'Logging in…' })
    expect(submitButton).toBeDisabled()
    expect(submitButton).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByLabelText(/^Email/)).toBeDisabled()
    expect(screen.getByLabelText(/^Password/)).toBeDisabled()

    resolveLogin({ data: mockAccount(), response: { ok: true, status: 200 } })
    await screen.findByText('Assistant page')
  })

  it('unexpected server error: shows a retryable "Could not log in" alert and does not navigate', async () => {
    login.mockResolvedValue({
      error: { error: { code: 'internal_error', message: 'The server had a problem.' } },
      response: { ok: false, status: 500 },
    })
    const user = userEvent.setup()
    renderForm()

    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not log in')
    expect(alert).toHaveTextContent('The server had a problem.')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.queryByText('Assistant page')).not.toBeInTheDocument()
  })

  it('network failure: renders the generic fallback message', async () => {
    login.mockResolvedValue({})
    const user = userEvent.setup()
    renderForm()

    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not log in')
    expect(alert).toHaveTextContent('Request failed with status 500')
  })

  it('accessibility: both fields are invalid and describe-by the same alert on a credentials error', async () => {
    mockInvalidCredentials()
    const user = userEvent.setup()
    renderForm()

    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    await screen.findByRole('alert')
    const emailInput = screen.getByLabelText(/^Email/)
    const passwordInput = screen.getByLabelText(/^Password/)
    expect(emailInput).toHaveAttribute('aria-invalid', 'true')
    expect(passwordInput).toHaveAttribute('aria-invalid', 'true')
    expect(emailInput).toHaveAttribute('aria-describedby', 'login-error')
    expect(passwordInput).toHaveAttribute('aria-describedby', 'login-error')
  })
})
