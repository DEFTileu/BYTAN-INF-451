import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useRoutes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'

import { planKeys, storePlanView } from '@/api/plan'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { ME, PROFILE } from '@/features/chat/fixtures'
import { fixtureView } from '@/features/plan/fixtures'
import { routes } from '@/routes'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const NOW = new Date()
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString()
const person = (id: string, source: 'sdu' | 'email', messages: number, last: string | null) => ({
  id,
  email: id + '@example.com',
  first_name: id === 'u1' ? 'Aru' : '',
  last_name: id === 'u1' ? 'S' : '',
  source,
  program: 'CS',
  year: 3,
  created_at: '2026-11-01T09:00:00Z',
  last_active_at: last,
  chats: 2,
  messages,
  plan_steps: 4,
})
const USERS = [
  person('u1', 'sdu', 30, hoursAgo(0.1)),
  person('u2', 'email', 12, hoursAgo(24 * 20)),
  person('u3', 'sdu', 0, null),
]
const failure = () => json({ error: 'unavailable', message: 'Catalog unavailable' }, 503)
function start(access: 'admin' | 'student' | 'anonymous' = 'admin', path = '/admin/catalog') {
  let course = { code: 'MAT101', title: 'Algebra', credits: 5 }
  let isOpen = true
  let demoEnabled = false
  const errors = new Set<string>()
  const writes: unknown[] = []
  const fetcher = vi.fn(async (raw: string, init: RequestInit) => {
    const { pathname, searchParams } = new URL(raw, 'http://localhost')
    const method = init.method ?? 'GET'
    if (errors.delete(method + ' ' + pathname)) return failure()
    if (pathname === '/api/auth/me')
      return access === 'anonymous'
        ? json({ error: 'unauthenticated' }, 401)
        : json({ ...ME, is_admin: access === 'admin' })
    if (pathname === '/api/admin/registration-window') {
      if (method === 'PUT') isOpen = JSON.parse(String(init.body)).is_open
      return json({ is_open: isOpen })
    }
    if (pathname === '/api/admin/demo-data') {
      if (method === 'PUT') demoEnabled = JSON.parse(String(init.body)).enabled
      return json({ enabled: demoEnabled })
    }
    if (pathname === '/api/admin/courses') {
      const search = (searchParams.get('q') ?? '').toLowerCase()
      return json(
        [course].filter((c) =>
          [c.code, c.title].some((value) => value.toLowerCase().includes(search)),
        ),
      )
    }
    if (pathname === '/api/admin/courses/MAT101' && method === 'PATCH') {
      const body = JSON.parse(String(init.body))
      writes.push(body)
      course = { ...course, ...body }
      return json(course)
    }
    if (pathname === '/api/admin/users') return json(USERS)
    if (pathname === '/api/auth/methods') return json({ email: true, sdu: false })
    if (pathname === '/api/me/profile') return json(PROFILE)
    if (pathname === '/api/courses' || pathname === '/api/chats') return json([])
    return json({}, 404)
  })
  vi.stubGlobal('fetch', fetcher)
  function App() {
    const path = useLocation().pathname
    const page = useRoutes(routes)
    return (
      <>
        <span data-testid="path">{path}</span>
        {page}
      </>
    )
  }
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const mount = () =>
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <MemoryRouter initialEntries={[path]}>
            <App />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    )
  return { mount, qc, user: userEvent.setup(), errors, fetcher, writes }
}
afterEach(() => vi.unstubAllGlobals())

it.each([
  ['anonymous', '/admin', '/login'],
  ['student', '/admin', '/'],
  ['anonymous', '/admin/catalog', '/login'],
  ['student', '/admin/catalog', '/'],
] as const)('guards direct entry for %s at %s', async (access, entry, path) => {
  const { mount, fetcher } = start(access, entry)
  mount()
  await waitFor(() =>
    expect(screen.getByTestId('path')).toHaveTextContent(new RegExp('^' + path + '$')),
  )
  expect(fetcher.mock.calls.some(([url]) => url.startsWith('/api/admin/'))).toBe(false)
})

it('recovers from an access check failure before requesting admin data', async () => {
  const { mount, errors, user, fetcher } = start()
  errors.add('GET /api/auth/me')
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not verify')
  expect(fetcher.mock.calls.some(([url]) => url.startsWith('/api/admin/'))).toBe(false)
  await user.click(screen.getByText('Try again'))
  expect(await screen.findByText('Algebra')).toBeVisible()
})

it('searches code and title and saves a validated edit only after explicit submission', async () => {
  const { mount, user, writes, errors } = start()
  mount()
  const search = await screen.findByRole('searchbox')
  await user.type(search, 'xyz')
  expect(await screen.findByText(/No matches/)).toBeVisible()
  for (const q of ['alg', 'mat101']) {
    await user.clear(search)
    await user.type(search, q)
    expect(await screen.findByText('Algebra')).toBeVisible()
  }
  await user.click(screen.getByRole('button', { name: 'Edit MAT101' }))
  const title = screen.getByLabelText('Course title')
  const credits = screen.getByRole('spinbutton')
  await user.clear(title)
  expect(screen.getByText('Save changes')).toBeDisabled()
  await user.type(title, ' Linear algebra ')
  await user.clear(credits)
  await user.type(credits, '100')
  expect(screen.getByText('Save changes')).toBeDisabled()
  await user.clear(credits)
  await user.type(credits, '0')
  expect(writes).toEqual([])
  errors.add('PATCH /api/admin/courses/MAT101')
  await user.click(screen.getByText('Save changes'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Catalog unavailable')
  expect(title).toHaveValue(' Linear algebra ')
  await user.click(screen.getByText('Save changes'))
  expect(await screen.findByRole('heading', { name: 'Linear algebra' })).toBeVisible()
  expect(writes).toEqual([{ title: 'Linear algebra', credits: 0 }])
})

it('recovers window reads and writes and shows the confirmed state in both directions', async () => {
  const { mount, errors, user } = start()
  errors.add('GET /api/admin/registration-window')
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('Catalog unavailable')
  expect(screen.queryByText('Open')).toBeNull()
  await user.click(screen.getByText('Try again'))
  errors.add('PUT /api/admin/registration-window')
  await user.click(await screen.findByText('Close window'))
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(screen.getByText('Open')).toBeVisible()
  await user.click(screen.getByText('Close window'))
  expect(await screen.findByText('Closed')).toBeVisible()
  await user.click(screen.getByText('Open window'))
  expect(await screen.findByText('Open')).toBeVisible()
})

it('reports a failed catalog refetch following a confirmed save and retries it', async () => {
  const { mount, errors, user, writes } = start()
  mount()
  await user.click(await screen.findByText('Edit'))
  await user.clear(screen.getByRole('spinbutton'))
  await user.type(screen.getByRole('spinbutton'), '7')
  errors.add('GET /api/admin/courses')
  await user.click(screen.getByText('Save changes'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Catalog unavailable')
  expect(writes).toEqual([{ credits: 7 }])
  await user.click(screen.getByText('Try again'))
  expect(await screen.findByText('Credits · 7')).toBeVisible()
})

it('opens on an overview built from the user list', async () => {
  const { mount } = start('admin', '/admin')
  mount()
  const totals = await screen.findByRole('region', { name: 'Students' })
  expect(totals).toHaveTextContent('3')
  expect(totals).toHaveTextContent('2 SDU · 1 email')
  expect(totals).toHaveTextContent('42')
  expect(screen.getByText('Registration window · Open')).toBeVisible()
  expect(screen.getByText('Demo data · Off')).toBeVisible()
  expect(screen.getByRole('link', { name: 'Manage' })).toHaveAttribute('href', '/admin/catalog')
  expect(screen.getAllByRole('link', { name: 'Aru S' })[0]).toHaveAttribute(
    'href',
    '/admin/users/u1',
  )
  expect(screen.queryByRole('link', { name: 'u3@example.com' })).toBeNull()
})

it('toggles demo data for all accounts on the overview with error recovery', async () => {
  const { mount, errors, user } = start('admin', '/admin')
  errors.add('GET /api/admin/demo-data')
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('Catalog unavailable')
  await user.click(screen.getByText('Try again'))
  const toggle = await screen.findByRole('switch', { name: 'Enable demo data for all accounts' })
  expect(toggle).toHaveAttribute('aria-checked', 'false')
  errors.add('PUT /api/admin/demo-data')
  await user.click(toggle)
  expect(await screen.findByRole('alert')).toHaveTextContent('Catalog unavailable')
  expect(toggle).toHaveAttribute('aria-checked', 'false')
  await user.click(toggle)
  await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'))
  expect(screen.getByText('Demo data · On')).toBeVisible()
  await user.click(toggle)
  await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'))
  expect(screen.getByText('Demo data · Off')).toBeVisible()
})

it('toggles demo data on the catalog page with error recovery, refreshes courses, and clears cached plans', async () => {
  const { mount, qc, user, errors, fetcher } = start('admin', '/admin/catalog')
  const base = fixtureView('midway')
  const sduView = { ...base, version: 5, term: { ...base.term, term_id: 's5', source: 'sdu' as const } }
  qc.setQueryData(planKeys.view('s5'), sduView)
  qc.setQueryData(planKeys.terms, { default_term_id: 's5', terms: [sduView.term] })
  errors.add('GET /api/admin/demo-data')
  mount()
  expect(await screen.findByText('Algebra')).toBeVisible()
  expect(await screen.findByRole('alert')).toHaveTextContent('Catalog unavailable')
  await user.click(screen.getByText('Try again'))
  const toggle = await screen.findByRole('switch', { name: 'Enable demo data for all accounts' })
  errors.add('PUT /api/admin/demo-data')
  await user.click(toggle)
  expect(await screen.findByRole('alert')).toHaveTextContent('Catalog unavailable')
  expect(toggle).toHaveAttribute('aria-checked', 'false')

  const courseCallsBefore = fetcher.mock.calls.filter(([url]) =>
    url.startsWith('/api/admin/courses'),
  ).length
  await user.click(toggle)
  await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'))
  expect(qc.getQueryData(planKeys.view('s5'))).toBeUndefined()
  expect(qc.getQueryData(planKeys.terms)).toBeUndefined()
  await waitFor(() => {
    const courseCallsAfter = fetcher.mock.calls.filter(([url]) =>
      url.startsWith('/api/admin/courses'),
    ).length
    expect(courseCallsAfter).toBeGreaterThan(courseCallsBefore)
  })
})

it('storePlanView replaces a higher-version SDU plan when the data source switches to demo', () => {
  const qc = new QueryClient()
  const base = fixtureView('midway')
  const live = { ...base, version: 5, term: { ...base.term, term_id: 's5', source: 'sdu' as const } }
  const demo = { ...base, version: 0, term: { ...base.term, term_id: 's5', source: 'demo' as const } }
  storePlanView(qc, live)
  expect(qc.getQueryData(planKeys.view('s5'))).toEqual(live)
  storePlanView(qc, demo)
  expect(qc.getQueryData(planKeys.view('s5'))).toEqual(demo)
})
