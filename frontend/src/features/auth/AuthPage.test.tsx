import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { keys } from '@/api/queries'
import { AuthPage } from '@/features/auth/AuthPage'
import { readNotice, setNotice } from '@/features/auth/notice'

const ME = {
  id: '1',
  email: 'student@sdu.edu.kz',
  first_name: '',
  last_name: '',
  program: '',
  year: null,
  credit_limit: 21,
  source: 'email',
  language: 'en',
  theme: 'system',
  synced_at: null,
}

const respond = (body: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => body }) as unknown as Response

const fetchMock = vi.fn()

/** Answers the auth endpoints; `extra` overrides a URL's response for one test. */
function serve(extra: Record<string, Response> = {}) {
  fetchMock.mockImplementation(async (url: string) => {
    if (url in extra) return extra[url]
    if (url === '/api/auth/methods') return respond({ email: true, sdu: true })
    if (url === '/api/auth/register' || url === '/api/auth/login') return respond(ME)
    throw new Error(`unexpected request ${url}`)
  })
}

function renderAuth(path: string) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<p>Workspace home</p>} />
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return qc
}

const calledApi = (url: string) => fetchMock.mock.calls.some(([called]) => called === url)

beforeEach(() => {
  fetchMock.mockReset()
  serve()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AuthPage', () => {
  it('rejects an email outside the SDU domain without calling the API', async () => {
    const user = userEvent.setup()
    renderAuth('/register')

    await user.type(await screen.findByLabelText('SDU email'), 'student@gmail.com')
    await user.type(screen.getByLabelText('Password'), 'longenough')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Use your @sdu.edu.kz email address.')
    expect(calledApi('/api/auth/register')).toBe(false)
  })

  it('requires at least 8 characters to create an account', async () => {
    const user = userEvent.setup()
    renderAuth('/register')

    await user.type(await screen.findByLabelText('SDU email'), 'student@sdu.edu.kz')
    await user.type(screen.getByLabelText('Password'), 'short')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Use at least 8 characters')
    expect(calledApi('/api/auth/register')).toBe(false)
  })

  it('registers with the email and password, then goes to the home page', async () => {
    const user = userEvent.setup()
    renderAuth('/register')

    await user.type(await screen.findByLabelText('SDU email'), 'student@sdu.edu.kz')
    await user.type(screen.getByLabelText('Password'), 'longenough')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/register',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'student@sdu.edu.kz', password: 'longenough' }),
      }),
    )
    expect(await screen.findByText('Workspace home')).toBeInTheDocument()
  })

  it('shows the server message when the account request fails', async () => {
    serve({
      '/api/auth/register': respond(
        { error: 'email_taken', message: 'An account with this email already exists.' },
        409,
      ),
    })
    const user = userEvent.setup()
    renderAuth('/register')

    await user.type(await screen.findByLabelText('SDU email'), 'student@sdu.edu.kz')
    await user.type(screen.getByLabelText('Password'), 'longenough')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'An account with this email already exists.',
    )
    expect(screen.queryByText('Workspace home')).not.toBeInTheDocument()
  })

  it('hides the SDU button and its divider when the server does not offer SDU sign-in', async () => {
    serve({ '/api/auth/methods': respond({ email: true, sdu: false }) })
    const qc = renderAuth('/login')

    await waitFor(() => expect(qc.getQueryData(keys.methods)).toEqual({ email: true, sdu: false }))
    expect(
      screen.queryByRole('link', { name: /Continue with SDU Platform/ }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('or with email')).not.toBeInTheDocument()
  })

  it('links the SDU button as a full-page navigation when SDU sign-in is offered', async () => {
    renderAuth('/login')

    expect(await screen.findByRole('link', { name: /Continue with SDU Platform/ })).toHaveAttribute(
      'href',
      '/api/auth/sdu/start',
    )
  })

  it('explains a failed SDU sign-in once, without putting it in the URL', async () => {
    setNotice('sdu')
    renderAuth('/login')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'SDU sign-in failed. Try again or use email',
    )
    expect(readNotice()).toBeNull()
  })

  it('asks the user to sign in with SDU again when the SDU session ended', async () => {
    setNotice('sdu_expired')
    renderAuth('/login')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your SDU session ended. Sign in with SDU again',
    )
  })

  it('switches between create account and sign in', async () => {
    const user = userEvent.setup()
    renderAuth('/register')

    await user.click(await screen.findByRole('tab', { name: 'Sign in' }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('At least 8 characters')).not.toBeInTheDocument()
  })

  it('offers only SDU sign-in when email accounts are off, and sends /register to sign-in', async () => {
    serve({ '/api/auth/methods': respond({ email: false, sdu: true }) })
    renderAuth('/register')

    expect(await screen.findByRole('heading', { name: 'Sign in to BYTAN' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Continue with SDU Platform/ })).toBeInTheDocument()
    expect(screen.queryByLabelText('SDU email')).not.toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByText(/Create one/)).not.toBeInTheDocument()
  })
})
