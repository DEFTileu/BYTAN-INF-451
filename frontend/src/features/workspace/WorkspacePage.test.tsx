import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/authContext'
import { ASSISTANT_REPLY, ME, PROFILE, chatFixture } from '@/features/chat/fixtures'
import { WorkspacePage } from './WorkspacePage'

const SUGGESTED = 'Build a conflict-free timetable from my study plan'

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })

const sse = (events: [string, unknown][]) =>
  new Response(events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(''), {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  })

let fetchMock: ReturnType<typeof vi.fn>

const method = (init: unknown) => (init as RequestInit | undefined)?.method ?? 'GET'
const requests = (path: string, verb = 'GET') =>
  fetchMock.mock.calls.filter(([url, init]) => url === path && method(init) === verb)

function renderAt(path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <AuthContext.Provider value={{ account: ME, isLoading: false, isAuthenticated: true }}>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/" element={<WorkspacePage />} />
            <Route path="/chat/:chatId" element={<WorkspacePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  )
}

beforeEach(() => {
  window.localStorage.clear()
  // Desktop layout: the sidebar and the timetable pane are both on screen.
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query.includes('1024'),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  )
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const verb = method(init)
    if (url === '/api/me/profile') return json(PROFILE)
    if (url === '/api/courses') return json([])
    if (url === '/api/chats' && verb === 'GET')
      return json([
        { id: 'c1', title: 'Spring plan', meta: 'Variant C', updated_at: '2026-11-12T09:00:00Z' },
      ])
    if (url === '/api/chats' && verb === 'POST') return json(chatFixture('new1'))
    if (url === '/api/chats/new1') return json(chatFixture('new1', [ASSISTANT_REPLY]))
    if (url === '/api/chats/new1/messages')
      return sse([
        ['delta', { text: 'Sure.' }],
        ['done', ASSISTANT_REPLY],
      ])
    throw new Error(`unexpected ${verb} ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('WorkspacePage', () => {
  it('collapses the sidebar to a rail and remembers it across visits', async () => {
    const user = userEvent.setup()
    renderAt('/')
    const aside = screen.getByRole('complementary', { name: 'Chats' })
    expect(aside).toHaveStyle({ flexBasis: '256px' })

    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(aside).toHaveStyle({ flexBasis: '72px' })
    expect(window.localStorage.getItem('bytan.sidebarCollapsed')).toBe('1')
    expect(screen.getAllByRole('button', { name: 'Expand sidebar' })[0]).toHaveAttribute(
      'aria-expanded',
      'false',
    )

    cleanup()
    renderAt('/')
    expect(screen.getByRole('complementary', { name: 'Chats' })).toHaveStyle({ flexBasis: '72px' })
    expect(screen.queryByRole('button', { name: 'Collapse sidebar' })).not.toBeInTheDocument()
  })

  it('empty-state suggestions create a chat and send the suggestion into it', async () => {
    const user = userEvent.setup()
    renderAt('/')
    expect(screen.getByRole('heading', { name: 'What should we plan?' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Build my timetable/ }))

    await waitFor(() => expect(requests('/api/chats', 'POST')).toHaveLength(1))
    await waitFor(() => expect(requests('/api/chats/new1/messages', 'POST')).toHaveLength(1))
    const body = (requests('/api/chats/new1/messages', 'POST')[0]?.[1] as RequestInit).body
    expect(JSON.parse(body as string)).toEqual({ text: SUGGESTED })
  })
})
