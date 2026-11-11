import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/authContext'
import type { Chat, Message, Variant } from '@/api/types'
import { ASSISTANT_REPLY, ME, PROFILE, VARIANT, chatFixture } from '@/features/chat/fixtures'
import { WorkspacePage } from './WorkspacePage'

const encoder = new TextEncoder()

/** A response whose body the test writes to event by event, like a live SSE connection. */
function liveStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) })
  return {
    response: new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    emit: (event: string, data: unknown) =>
      controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)),
    close: () => controller.close(),
  }
}

const withId = (id: string): Variant => ({ ...VARIANT, id })
const userMsg = (text: string): Message => ({
  id: 'u-1',
  role: 'user',
  text,
  tools: [],
  cards: [],
  question: null,
  created_at: '2026-11-12T09:00:00Z',
})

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

  it('disables Save while a turn streams and after it fails, showing only persisted variants', async () => {
    const user = userEvent.setup()
    const stream = liveStream()
    let chat: Chat = { ...chatFixture('c1'), variants: [withId('v-saved')] }
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === '/api/me/profile') return json(PROFILE)
      if (url === '/api/courses') return json([])
      if (url === '/api/chats') return json([])
      if (url === '/api/chats/c1' && method(init) === 'GET') return json(chat)
      if (url === '/api/chats/c1/messages') return stream.response
      throw new Error(`unexpected ${method(init)} ${url}`)
    })
    renderAt('/chat/c1')
    await screen.findByText('1 variants')

    await user.type(screen.getByRole('textbox'), 'Compare the plans')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    stream.emit('variants', { variants: [withId('v-live-1'), withId('v-live-2')] })
    await screen.findByText('Answering…')
    expect(screen.getByRole('button', { name: 'Save this variant' })).toBeDisabled()

    chat = { ...chat, messages: [userMsg('Compare the plans')] }
    stream.emit('error', { error: 'llm_unavailable', message: 'down' })
    stream.close()
    await screen.findByText('1 variants')
    expect(screen.getByRole('button', { name: 'Save this variant' })).toBeDisabled()
    expect(screen.getAllByText('Compare the plans')).toHaveLength(1)
  })

  it('shows the saved variant after a turn that saved a plan finishes', async () => {
    const user = userEvent.setup()
    const stream = liveStream()
    const saved = withId('v-saved')
    let chat: Chat = { ...chatFixture('c1'), variants: [saved] }
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === '/api/chats/c1' && method(init) === 'GET') return json(chat)
      if (url === '/api/chats/c1/messages') return stream.response
      throw new Error(`unexpected ${url}`)
    })
    renderAt('/chat/c1')
    await screen.findByText('1 variants')

    await user.type(screen.getByRole('textbox'), 'Save it')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    chat = {
      ...chat,
      messages: [userMsg('Save it'), ASSISTANT_REPLY],
      saved: { variant: saved, saved_at: '2026-11-12T09:01:00Z' },
    }
    stream.emit('done', {
      ...ASSISTANT_REPLY,
      cards: [{ kind: 'saved', data: { variant: saved } }],
    })
    stream.close()

    expect(await screen.findByText('Saved · variant A')).toBeInTheDocument()
  })

  it('resets the picked variant when the chat changes', async () => {
    const user = userEvent.setup()
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === '/api/chats')
        return json([
          { id: 'c1', title: 'Spring plan', meta: '', updated_at: '2026-11-12T09:00:00Z' },
          { id: 'c2', title: 'Other plan', meta: '', updated_at: '2026-11-11T09:00:00Z' },
        ])
      if (url === '/api/chats/c1')
        return json({ ...chatFixture('c1'), variants: [withId('v-a'), withId('v-b')] })
      // Same variant id as c1's second variant, but listed first here.
      if (url === '/api/chats/c2')
        return json({
          ...chatFixture('c2'),
          title: 'Other plan',
          variants: [withId('v-c'), withId('v-b')],
        })
      if (url === '/api/me/profile') return json(PROFILE)
      if (url === '/api/courses') return json([])
      throw new Error(`unexpected ${method(init)} ${url}`)
    })
    renderAt('/chat/c1')
    const switcher = await screen.findByRole('radiogroup', { name: 'Variants' })
    await user.click(within(switcher).getByRole('radio', { name: 'B' }))
    expect(within(switcher).getByRole('radio', { name: 'B' })).toHaveAttribute(
      'aria-checked',
      'true',
    )

    await user.click(screen.getByText('Other plan'))
    const next = await screen.findByRole('radiogroup', { name: 'Variants' })
    await waitFor(() =>
      expect(within(next).getByRole('radio', { name: 'A' })).toHaveAttribute(
        'aria-checked',
        'true',
      ),
    )
  })
})
