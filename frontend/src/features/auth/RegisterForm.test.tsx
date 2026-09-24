import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { RegisterForm } from '@/features/auth/RegisterForm'

const { registerAccount } = vi.hoisted(() => ({ registerAccount: vi.fn() }))

vi.mock('@/api/generated', () => ({ registerAccount }))

function renderForm() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/register']}>
        <Routes>
          <Route path="/register" element={<RegisterForm />} />
          <Route path="/login" element={<div>Login page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/^Email/), 'student@sdu.edu.kz')
  await user.type(screen.getByLabelText(/^Password/), 'correct-horse')
}

beforeEach(() => {
  registerAccount.mockReset()
})

describe('RegisterForm', () => {
  it('default: renders empty fields and an enabled submit button', () => {
    renderForm()

    expect(screen.getByLabelText(/^Email/)).toHaveValue('')
    expect(screen.getByLabelText(/^Password/)).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Create account' })).toBeEnabled()
    expect(screen.getByText('At least 8 characters.')).toBeInTheDocument()
  })

  it('QA scenario 1: creates the account and redirects to /login on success', async () => {
    registerAccount.mockResolvedValue({
      data: { id: '1', email: 'student@sdu.edu.kz', created_at: '2026-01-01T00:00:00Z' },
      response: { ok: true, status: 201 },
    })
    const user = userEvent.setup()
    renderForm()

    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText('Login page')).toBeInTheDocument()
    expect(registerAccount).toHaveBeenCalledWith({
      body: { email: 'student@sdu.edu.kz', password: 'correct-horse' },
    })
  })

  it('QA scenario 2: shows the duplicate-email message and stays on the page for a 409', async () => {
    registerAccount.mockResolvedValue({
      error: { error: { code: 'email_already_registered', message: 'Email already registered.' } },
      response: { ok: false, status: 409 },
    })
    const user = userEvent.setup()
    renderForm()

    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText(/This email is already registered\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Log in instead' })).toHaveAttribute('href', '/login')
    expect(screen.queryByText('Login page')).not.toBeInTheDocument()
    // The error is tied to the email field, not floated as a top-level alert.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('validation: blocks submit and shows per-field errors for empty fields', async () => {
    const user = userEvent.setup()
    renderForm()

    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText('Enter your email.')).toBeInTheDocument()
    expect(screen.getByText('Enter a password.')).toBeInTheDocument()
    expect(registerAccount).not.toHaveBeenCalled()
    expect(screen.getByLabelText(/^Email/)).toHaveFocus()
  })

  it('validation: rejects an invalid email shape and a too-short password', async () => {
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByLabelText(/^Email/), 'not-an-email')
    await user.type(screen.getByLabelText(/^Password/), 'short')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument()
    expect(screen.getByText('Password must be at least 8 characters.')).toBeInTheDocument()
    expect(registerAccount).not.toHaveBeenCalled()
  })

  it('validation: rejects an email outside the SDU domain', async () => {
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByLabelText(/^Email/), 'student@example.com')
    await user.type(screen.getByLabelText(/^Password/), 'correct-horse')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText('Use an @sdu.edu.kz email address.')).toBeInTheDocument()
    expect(registerAccount).not.toHaveBeenCalled()
  })

  it('associates the email error with the field via aria-describedby and marks it invalid', async () => {
    const user = userEvent.setup()
    renderForm()

    await user.click(screen.getByRole('button', { name: 'Create account' }))

    const emailInput = await screen.findByLabelText(/^Email/)
    expect(emailInput).toHaveAttribute('aria-invalid', 'true')
    expect(emailInput).toHaveAttribute('aria-describedby', 'email-error')
    expect(document.getElementById('email-error')).toHaveTextContent('Enter your email.')
  })

  it('submitting: disables the fields and the submit button, and announces busy', async () => {
    let resolveRegister!: (value: unknown) => void
    registerAccount.mockReturnValue(
      new Promise((resolve) => {
        resolveRegister = resolve
      }),
    )
    const user = userEvent.setup()
    renderForm()

    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    const submitButton = await screen.findByRole('button', { name: 'Creating account…' })
    expect(submitButton).toBeDisabled()
    expect(submitButton).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByLabelText(/^Email/)).toBeDisabled()
    expect(screen.getByLabelText(/^Password/)).toBeDisabled()

    resolveRegister({
      data: { id: '1', email: 'student@sdu.edu.kz', created_at: '2026-01-01T00:00:00Z' },
      response: { ok: true, status: 201 },
    })
    await screen.findByText('Login page')
  })

  it('unexpected server error: shows a retryable alert and does not navigate', async () => {
    registerAccount.mockResolvedValue({
      error: { error: { code: 'internal_error', message: 'The server had a problem.' } },
      response: { ok: false, status: 500 },
    })
    const user = userEvent.setup()
    renderForm()

    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not create your account')
    expect(alert).toHaveTextContent('The server had a problem.')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.queryByText('Login page')).not.toBeInTheDocument()
  })

  it('network failure: renders the generic fallback message', async () => {
    // No `response` at all — the request never completed. `unwrap` (frontend/src/api/client.ts)
    // treats this as a retryable server-side failure rather than surfacing `undefined`.
    registerAccount.mockResolvedValue({})
    const user = userEvent.setup()
    renderForm()

    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not create your account')
    expect(alert).toHaveTextContent('Request failed with status 500')
  })
})
