import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/authContext'
import type { Chat, Message, Variant } from '@/api/types'
import { ASSISTANT_REPLY, ME, PROFILE, VARIANT, chatFixture } from '@/features/chat/fixtures'
import { WorkspacePage } from './WorkspacePage'
import { TERMS, fixture } from '@/features/plan/fixtures'
import { installFakeSockets, liveSocket } from '@/test/fakeSocket'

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

let fetchMock: ReturnType<typeof vi.fn>
let sockets: ReturnType<typeof installFakeSockets>

const method = (init: unknown) => (init as RequestInit | undefined)?.method ?? 'GET'
const requests = (path: string, verb = 'GET') =>
  fetchMock.mock.calls.filter(([url, init]) => url === path && method(init) === verb)

function renderAt(path: string, account = ME) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <AuthContext.Provider value={{ account, isLoading: false, isAuthenticated: true }}>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/" element={<WorkspacePage />} />
            <Route path="/:chatId" element={<WorkspacePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  )
}

beforeEach(() => {
  window.localStorage.clear()
  window.localStorage.setItem('bytan.tourSeen', '1')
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
    if (String(url).endsWith('/socket')) return json({ ticket: 't' })
    const verb = method(init)
    if (url === '/api/me/profile') return json(PROFILE)
    if (url === '/api/courses') return json([])
    if (url === '/api/chats' && verb === 'GET')
      return json([
        { id: 'c1', title: 'Spring plan', meta: 'Variant C', updated_at: '2026-11-12T09:00:00Z' },
      ])
    if (url === '/api/chats' && verb === 'POST') return json(chatFixture('new1'))
    if (url === '/api/chats/new1') return json(chatFixture('new1', [ASSISTANT_REPLY]))
    throw new Error(`unexpected ${verb} ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  sockets = installFakeSockets([
    ['delta', { text: 'Sure.' }],
    ['done', ASSISTANT_REPLY],
  ])
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('WorkspacePage', () => {
  it('identifies sample data for demo accounts and SDU accounts in demo mode, but not live SDU accounts', () => {
    renderAt('/')
    expect(screen.getByText(/Demo data.*sample courses and student profile/i)).toBeInTheDocument()
    cleanup()
    renderAt('/', { ...ME, source: 'sdu', demo_data: false })
    expect(
      screen.queryByText(/Demo data.*sample courses and student profile/i),
    ).not.toBeInTheDocument()
    cleanup()
    renderAt('/', { ...ME, source: 'sdu', demo_data: true })
    expect(screen.getByText(/Demo data.*sample courses and student profile/i)).toBeInTheDocument()
  })

  it('shows the demo notice on mobile', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList)
    renderAt('/')
    expect(screen.getByText(/Demo data.*sample courses and student profile/i)).toBeInTheDocument()
  })

  it('collapses the sidebar to a rail and remembers it across visits', async () => {
    const user = userEvent.setup()
    renderAt('/')
    const aside = screen.getByRole('complementary', { name: 'Chats' })
    expect(aside).toHaveStyle({ flexBasis: '256px' })

    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(aside).toHaveStyle({ flexBasis: '72px' })
    expect(window.localStorage.getItem('bytan.sidebarCollapsed')).toBe('1')
    expect(within(aside).getAllByRole('button', { name: 'Expand sidebar' })[0]).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(
      within(aside).queryByRole('button', { name: 'Collapse sidebar' }),
    ).not.toBeInTheDocument()
    expect(within(aside).getByRole('button', { name: 'New chat' })).toBeInTheDocument()
    expect(within(aside).getByRole('button', { name: 'Profile and settings' })).toBeInTheDocument()

    cleanup()
    renderAt('/')
    expect(screen.getByRole('complementary', { name: 'Chats' })).toHaveStyle({ flexBasis: '72px' })
    expect(screen.queryByRole('button', { name: 'Collapse sidebar' })).not.toBeInTheDocument()
  })

  it('keeps keyboard focus on the sidebar toggle when collapsing and reopening', async () => {
    const user = userEvent.setup()
    renderAt('/')
    const aside = screen.getByRole('complementary', { name: 'Chats' })
    const sidebar = within(aside)

    const collapse = sidebar.getByRole('button', { name: 'Collapse sidebar' })
    collapse.focus()
    await user.keyboard('{Enter}')
    const [expand] = sidebar.getAllByRole('button', { name: 'Expand sidebar' })
    if (!expand) throw new Error('Expected a sidebar expand button')
    expect(expand).toHaveFocus()

    await user.tab()
    expect(sidebar.getByRole('button', { name: 'New chat' })).toHaveFocus()

    await user.tab({ shift: true })
    await user.keyboard('{Enter}')
    expect(collapse).toHaveFocus()
    expect(aside).toHaveClass('overflow-clip')
    expect(aside).toHaveStyle({ 'flex-basis': '256px', transition: 'none' })
    expect(collapse.closest('[aria-hidden="false"]')).not.toHaveClass('transition-opacity')

    await user.keyboard('{Enter}')
    expect(expand).toHaveFocus()
    expect(aside).toHaveStyle({ 'flex-basis': '72px', transition: 'none' })
    expect(expand.closest('[aria-hidden="false"]')).not.toHaveClass('transition-opacity')

    await user.click(expand)
    expect(aside.style.transition).toContain('flex-basis')
  })

  it.each(['Search chats', 'Recent chats'])('moves keyboard focus into %s', async (label) => {
    const user = userEvent.setup()
    renderAt('/')
    const aside = screen.getByRole('complementary', { name: 'Chats' })
    const sidebar = within(aside)
    const chat = await sidebar.findByRole('button', { name: 'Spring plan Variant C' })
    const search = sidebar.getByRole('searchbox', { name: 'Search chats' })

    await user.click(sidebar.getByRole('button', { name: 'Collapse sidebar' }))
    expect(aside.style.transition).toContain('flex-basis')
    sidebar.getByRole('button', { name: label }).focus()
    await user.keyboard('{Enter}')

    expect(label === 'Search chats' ? search : chat).toHaveFocus()
    expect(aside).toHaveStyle({ 'flex-basis': '256px', transition: 'none' })
  })

  it('empty-state suggestions create a chat and send the suggestion into it', async () => {
    const user = userEvent.setup()
    renderAt('/')
    expect(screen.getByRole('heading', { name: 'What should we plan?' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Build my timetable/ }))

    await waitFor(() => expect(requests('/api/chats', 'POST')).toHaveLength(1))
    await waitFor(() => expect(sockets).toHaveLength(1))
    expect(sockets[0]?.url).toMatch(/\/api\/chats\/new1\/ws$/)
    await waitFor(() => expect(sockets[0]?.sent).toEqual([{ ticket: 't' }, { text: SUGGESTED }]))
  })

  it('disables Save while a turn streams and after it fails, showing only persisted variants', async () => {
    const user = userEvent.setup()
    const stream = liveSocket()
    let chat: Chat = { ...chatFixture('c1'), variants: [withId('v-saved')] }
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/socket')) return json({ ticket: 't' })
      if (url === '/api/me/profile') return json(PROFILE)
      if (url === '/api/courses') return json([])
      if (url === '/api/chats') return json([])
      if (url === '/api/chats/c1' && method(init) === 'GET') return json(chat)
      throw new Error(`unexpected ${method(init)} ${url}`)
    })
    renderAt('/c1')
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
    const stream = liveSocket()
    const saved = withId('v-saved')
    let chat: Chat = { ...chatFixture('c1'), variants: [saved] }
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/socket')) return json({ ticket: 't' })
      if (url === '/api/chats/c1' && method(init) === 'GET') return json(chat)
      throw new Error(`unexpected ${url}`)
    })
    renderAt('/c1')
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
      if (String(url).endsWith('/socket')) return json({ ticket: 't' })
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
    renderAt('/c1')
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
  describe('the semester plan pane flag', () => {
    const mobile = () =>
      vi.spyOn(window, 'matchMedia').mockReturnValue({
        matches: false,
        addEventListener: () => {},
        removeEventListener: () => {},
      } as unknown as MediaQueryList)

    beforeEach(() => {
      const inner = fetchMock.getMockImplementation()
      fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
        if (url === '/api/terms') return json(TERMS)
        if (url === '/api/plan?term=s5') return json(fixture('midway').view)
        if (url === '/api/chats/c1') {
          const reply = { ...ASSISTANT_REPLY, term_id: 's5', plan_version: null }
          return json(chatFixture('c1', [reply]))
        }
        return inner?.(url, init)
      })
    })

    it('off: the timetable pane and the header credits stay, and the plan is never asked for', async () => {
      vi.stubEnv('VITE_PLANNER_V2', 'false')
      renderAt('/')
      expect(await screen.findByText('Credits')).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Semester plan' })).not.toBeInTheDocument()
      expect(requests('/api/terms')).toHaveLength(0)
      expect(requests('/api/plan?term=s5')).toHaveLength(0)
    })

    it('on, desktop: the plan pane replaces the timetable and holds the only credit meter', async () => {
      vi.stubEnv('VITE_PLANNER_V2', 'true')
      renderAt('/c1')
      expect(await screen.findByRole('region', { name: 'Semester plan' })).toBeInTheDocument()
      expect(await screen.findByRole('combobox', { name: 'Semester' })).toBeInTheDocument()
      expect(screen.queryByText(/\d+ \/ \d+ credits/)).not.toBeInTheDocument()
      expect(screen.getAllByRole('meter')).toHaveLength(1)
    })

    it('off, phone: the header shows credits', async () => {
      vi.stubEnv('VITE_PLANNER_V2', 'false')
      mobile()
      renderAt('/')
      expect(screen.getByText(/\d+ \/ \d+ credits/)).toBeInTheDocument()
    })

    it('on, phone: the header drops the credits and the timetable tab shows the plan pane', async () => {
      vi.stubEnv('VITE_PLANNER_V2', 'true')
      mobile()
      renderAt('/c1')
      expect(screen.queryByText(/\d+ \/ \d+ credits/)).not.toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Semester plan' })).not.toBeInTheDocument()

      await userEvent.click(await screen.findByRole('tab', { name: /Plan/ }))
      expect(await screen.findByRole('region', { name: 'Semester plan' })).toBeInTheDocument()
      expect(await screen.findByRole('combobox', { name: 'Semester' })).toBeInTheDocument()
    })
  })
})
