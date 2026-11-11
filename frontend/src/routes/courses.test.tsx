import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useRoutes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '@/features/auth/AuthProvider'
import { routes } from '@/routes'

const api = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  getSignInMethods: vi.fn(),
  getStudentProfile: vi.fn(),
  listCourses: vi.fn(),
  checkEligibility: vi.fn(),
  recommendCourses: vi.fn(),
  login: vi.fn(),
}))

vi.mock('@/api/generated', () => api)

function ok<T>(data: T) {
  return Promise.resolve({ data, response: { ok: true, status: 200 } })
}

const ACCOUNT = {
  id: '1',
  email: 'student@sdu.edu.kz',
  created_at: '2026-01-01T00:00:00Z',
  first_name: null,
  last_name: null,
}

const COURSE = {
  code: 'INF271',
  title: 'Databases',
  credits: 6,
  kind: 'mandatory',
  department: 'Computer Science',
  sections: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  api.getSignInMethods.mockImplementation(() =>
    ok({
      sdu_platform: { available: false },
      email: { available: true },
      email_registration: { available: true },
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
  api.listCourses.mockImplementation(() => ok({ items: [COURSE], total: 1, limit: 100, offset: 0 }))
  api.checkEligibility.mockImplementation(() =>
    ok({ course_code: 'INF271', eligible: true, reasons: [] }),
  )
  api.recommendCourses.mockImplementation(() =>
    ok({
      complete: true,
      items: [],
      missing_data: [],
      credit_budget: { applied: false, remaining_credits: null },
    }),
  )
})

function Probe() {
  const location = useLocation()
  return (
    <output aria-label="Location">
      {location.pathname}
      {location.search}
    </output>
  )
}

function App() {
  return (
    <>
      {useRoutes(routes)}
      <Probe />
    </>
  )
}

function renderApp(entry: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={[entry]}>
          <App />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('/courses', () => {
  it('shows the catalog to a signed-in student, without redirecting', async () => {
    api.getCurrentAccount.mockImplementation(() => ok(ACCOUNT))
    renderApp('/courses')

    expect(await screen.findByRole('heading', { name: 'Course catalog' })).toBeVisible()
    expect(await screen.findByRole('heading', { level: 2, name: 'Databases' })).toBeVisible()
    expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent(/^\/courses$/)
  })

  it('restores the URL filters on a reload', async () => {
    api.getCurrentAccount.mockImplementation(() => ok(ACCOUNT))
    renderApp('/courses?search=data&credits=6')

    expect(await screen.findByRole('searchbox', { name: /Search courses/ })).toHaveValue('data')
    expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent(
      '/courses?search=data&credits=6',
    )
    expect(api.listCourses).toHaveBeenCalledWith(
      expect.objectContaining({ query: expect.objectContaining({ search: 'data', credits: 6 }) }),
    )
  })

  it('links back to the assistant', async () => {
    api.getCurrentAccount.mockImplementation(() => ok(ACCOUNT))
    renderApp('/courses')

    expect(await screen.findByRole('link', { name: /Back to the assistant/ })).toHaveAttribute(
      'href',
      '/',
    )
  })

  it('sends a signed-out visitor to /login and back to the catalog after sign-in', async () => {
    api.getCurrentAccount.mockImplementationOnce(() =>
      Promise.resolve({
        error: { error: { code: 'not_authenticated', message: 'Not authenticated.' } },
        response: { ok: false, status: 401 },
      }),
    )
    api.login.mockImplementation(() => {
      api.getCurrentAccount.mockImplementation(() => ok(ACCOUNT))
      return ok(ACCOUNT)
    })
    const user = userEvent.setup()
    renderApp('/courses?search=data')

    await screen.findByRole('heading', { name: 'Log in to BYTAN' })
    expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent(
      '/login?next=%2Fcourses%3Fsearch%3Ddata',
    )

    await user.type(await screen.findByLabelText(/^Email/), 'student@sdu.edu.kz')
    await user.type(screen.getByLabelText(/^Password/), 'correct-horse')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByRole('heading', { name: 'Course catalog' })).toBeVisible()
    expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent(
      '/courses?search=data',
    )
  })
})
