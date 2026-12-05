import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useRoutes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'

import type { AdminUser, AdminUserDetail } from '@/api/types'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { ME } from '@/features/chat/fixtures'
import { routes } from '@/routes'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const USER: AdminUser = {
  id: 'u1',
  email: 'aru@example.com',
  first_name: 'Aru',
  last_name: 'S',
  source: 'sdu',
  program: 'CS',
  year: 3,
  created_at: '2026-11-01T09:00:00Z',
  last_active_at: '2026-12-01T09:00:00Z',
  chats: 2,
  messages: 5,
  plan_steps: 1,
}
const DETAIL: AdminUserDetail = {
  user: USER,
  chats: [
    { id: 'c2', messages: 4, updated_at: '2026-12-01T09:00:00Z' },
    { id: 'c1', messages: 1, updated_at: '2026-11-20T09:00:00Z' },
  ],
  plans: [
    {
      term_id: 's5',
      chat_id: null,
      demo: false,
      version: 3,
      updated_at: '2026-12-01T08:00:00Z',
      steps: [
        {
          actor: 'assistant',
          items: [{ code: 'add', params: { code: 'INF351' } }],
          summary: '+INF351',
        },
      ],
    },
  ],
  activity: [
    { kind: 'message', at: '2026-12-01T09:00:00Z', chat_id: 'c2' },
    { kind: 'sign_in', at: '2026-11-01T09:00:00Z', chat_id: null },
  ],
}

function start(access: 'admin' | 'student', path: string) {
  let usersFail = true
  const fetcher = vi.fn(async (raw: string) => {
    const { pathname } = new URL(raw, 'http://localhost')
    if (pathname === '/api/auth/me') return json({ ...ME, is_admin: access === 'admin' })
    if (pathname === '/api/admin/users') {
      if (usersFail) {
        usersFail = false
        return json({ error: 'unavailable', message: 'Users unavailable' }, 503)
      }
      return json([USER])
    }
    if (pathname === '/api/admin/users/u1') return json(DETAIL)
    if (pathname === '/api/admin/users/u2')
      return json({ ...DETAIL, chats: [], plans: [], activity: [] })
    if (pathname.startsWith('/api/admin/users/'))
      return json({ error: 'not_found', message: 'Unknown' }, 404)
    return json([])
  })
  vi.stubGlobal('fetch', fetcher)
  function App() {
    const page = useRoutes(routes)
    return (
      <>
        <span data-testid="path">{useLocation().pathname}</span>
        {page}
      </>
    )
  }
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
  return { fetcher, user: userEvent.setup() }
}
afterEach(() => vi.unstubAllGlobals())

it('keeps students out without requesting user data', async () => {
  const { fetcher } = start('student', '/admin/users/u1')
  await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent(/^\/$/))
  expect(fetcher.mock.calls.some(([url]) => String(url).startsWith('/api/admin/'))).toBe(false)
})

it('lists users after a failed read and opens a user with steps and activity, no titles', async () => {
  const { user } = start('admin', '/admin/users')
  expect(await screen.findByRole('alert')).toHaveTextContent('Users unavailable')
  await user.click(screen.getByText('Try again'))
  const [first] = await screen.findAllByRole('link', { name: 'Aru S' })
  const row = first?.closest('tr') as HTMLElement
  expect(within(row).getByText('aru@example.com', { exact: false })).toBeVisible()
  expect(within(row).getByText('5')).toBeVisible()
  await user.click(first as HTMLElement)
  expect(await screen.findByText(/Semester plan · s5/)).toBeVisible()
  expect(screen.getByText('Assistant')).toBeVisible()
  expect(screen.getByRole('link', { name: /Back to users/ })).toHaveAttribute(
    'href',
    '/admin/users',
  )
  expect(screen.getByText('Sent a message')).toBeVisible()
  expect(screen.getAllByText('Chat c2').length).toBeGreaterThan(0)
  expect(screen.getByText('Signed in')).toBeVisible()
  expect(screen.getByText('Chat c1')).toBeVisible()
  expect(screen.queryByText('No plans yet.')).toBeNull()
})

it('says when the account is gone', async () => {
  start('admin', '/admin/users/gone')
  expect(await screen.findByText('This account no longer exists.')).toBeVisible()
})

it('shows empty chats, plans and activity', async () => {
  start('admin', '/admin/users/u2')
  expect(await screen.findByText('No plans yet.')).toBeVisible()
  expect(screen.getByText('No chats.')).toBeVisible()
  expect(screen.getByText('No activity yet.')).toBeVisible()
})

it('filters by search and sign-in, and says when nobody matches', async () => {
  const { user } = start('admin', '/admin/users')
  await user.click(await screen.findByText('Try again'))
  await screen.findAllByRole('link', { name: 'Aru S' })
  await user.click(screen.getByRole('button', { name: 'Email' }))
  expect(await screen.findByText('No users match these filters')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Clear filters' }))
  await user.type(screen.getByRole('searchbox'), 'cs')
  expect(screen.getAllByRole('link', { name: 'Aru S' }).length).toBeGreaterThan(0)
})
