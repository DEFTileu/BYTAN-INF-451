import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ChatV2, MessageV2, QuestionV2 } from '@/api/assistantV2'
import type { PlanView } from '@/api/types'
import { AuthContext } from '@/features/auth/authContext'
import { ME, PROFILE } from '@/features/chat/fixtures'
import { TERMS, fixtureView } from '@/features/plan/fixtures'
import { installFakeSockets, liveSocket, v2Turn } from '@/test/fakeSocket'
import { WorkspacePage } from './WorkspacePage'

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })

// The plan before the turn: its last step is not the INF271 the turn adds.
const MIDWAY: PlanView = { ...fixtureView('midway'), last_step: null }
const SPRING = fixtureView('preview')

const QUESTION: QuestionV2 = {
  id: 'next_step',
  purpose: 'next_step',
  ref: null,
  title: 'Where do we start?',
  options: [
    { id: 'show_timetable', label: 'Show the timetable', meta: '' },
    { id: 'finalize', label: 'Done: build the checklist', meta: '' },
  ],
  multi: false,
}

const BRIEF: MessageV2 = {
  id: 'm-brief',
  role: 'assistant',
  text: 'Fall 2027 · semester 5. Registration is open.',
  term_id: 's5',
  plan_version: 3,
  tools: [],
  cards: [],
  question: QUESTION,
  created_at: '2027-08-20T09:30:00Z',
}

const chatOf = (id: string, messages: MessageV2[] = [], title = 'New chat'): ChatV2 => ({
  id,
  title,
  messages,
  variants: [],
  saved: null,
})

/** The plan after the assistant added INF271, a course the pane has a row for. */
const AFTER: PlanView = {
  ...MIDWAY,
  version: MIDWAY.version + 1,
  credits: MIDWAY.credits + 6,
  last_step: {
    actor: 'assistant',
    summary: '+INF271',
    items: [{ code: 'add', params: { code: 'INF271' } }],
  },
}

let fetchMock: ReturnType<typeof vi.fn>
let sockets: ReturnType<typeof installFakeSockets>
let chats: Record<string, ChatV2>
const scrolled: string[] = []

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

const media = (desktop: boolean) =>
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: desktop && query.includes('1024'),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  )

beforeEach(() => {
  window.localStorage.clear()
  scrolled.length = 0
  window.HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
    scrolled.push(this.id)
  }
  media(true)
  vi.stubEnv('VITE_PLANNER_V2', 'true')
  chats = { c1: chatOf('c1', [BRIEF], 'Plan for fall 2027') }
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const verb = method(init)
    if (String(url).endsWith('/socket')) return json({ ticket: 't' })
    if (url === '/api/me/profile') return json(PROFILE)
    if (url === '/api/courses') return json([])
    if (url === '/api/terms') return json(TERMS)
    if (url === '/api/plan?term=s5') return json(MIDWAY)
    if (url === '/api/plan?term=s6') return json(SPRING)
    if (url === '/api/chats' && verb === 'GET')
      return json([
        { id: 'c1', title: 'Plan for fall 2027', meta: '', updated_at: BRIEF.created_at },
      ])
    if (url === '/api/chats' && verb === 'POST') {
      chats.new1 = chatOf('new1')
      return json(chats.new1)
    }
    const id = String(url).replace('/api/chats/', '')
    if (chats[id]) return json(chats[id])
    throw new Error(`unexpected ${verb} ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  sockets = installFakeSockets()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

/** What the server holds once a turn is done: the refetch after it must find the reply. */
const stored = (reply: MessageV2) => {
  chats.c1 = chatOf('c1', [BRIEF, reply], 'Plan for fall 2027')
}

const greeting = { question_id: 'greeting', option_ids: [] }

describe('WorkspacePage with the v2 chat', () => {
  it('shows the stored brief, its question and the server chat title', async () => {
    renderAt('/c1')
    expect(await screen.findByText(/Fall 2027 · semester 5/)).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 1, name: 'Plan for fall 2027' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show the timetable' })).toBeInTheDocument()
    // The plan pane sits next to it, and it is the only credit meter.
    expect(await screen.findByRole('region', { name: 'Semester plan' })).toBeInTheDocument()
    expect(screen.getAllByRole('meter')).toHaveLength(1)
    // A chat that already has messages is not greeted again.
    expect(sockets).toHaveLength(0)
  })

  it('a chat the server has not named yet is shown as a new chat, in the language of the account', async () => {
    chats.c1 = chatOf('c1', [BRIEF])
    renderAt('/c1', { ...ME, language: 'ru' })
    expect(await screen.findByRole('heading', { level: 1, name: 'Новый чат' })).toBeInTheDocument()
  })

  it('the sidebar follows the language of the account', async () => {
    renderAt('/c1', { ...ME, language: 'ru' })
    expect(await screen.findByRole('button', { name: 'Новый чат' })).toBeInTheDocument()
    expect(screen.getByText('Недавние')).toBeInTheDocument()
    expect(screen.queryByText('Recent')).not.toBeInTheDocument()
  })

  it('a chat with no messages opens with the greeting for the term the pane shows', async () => {
    chats.c1 = chatOf('c1')
    const live = liveSocket()
    renderAt('/c1')

    await waitFor(() => expect(sockets).toHaveLength(1))
    await waitFor(() =>
      expect(sockets[0]?.sent).toEqual([{ ticket: 't' }, { term_id: 's5', action: greeting }]),
    )
    const turn = v2Turn(live)
    turn.emit('delta', { text: 'Fall 2027 · semester 5.' })
    turn.emit('question', QUESTION)
    expect(await screen.findByText('Fall 2027 · semester 5.')).toBeInTheDocument()
    // No student bubble for the greeting.
    expect(document.querySelectorAll('.bg-muted.rounded-2xl')).toHaveLength(0)
    turn.emit('done', { ...BRIEF })
    live.close()
    await screen.findByRole('button', { name: 'Show the timetable' })
    expect(sockets[0]?.sent.filter((f) => JSON.stringify(f).includes('greeting'))).toHaveLength(1)
  })

  it('from the empty screen a next step makes the chat, greets it, then sends the step', async () => {
    installFakeSockets([
      ['delta', { text: 'ok' }, { turn_id: 'x', seq: 1 }],
      ['done', { ...BRIEF, question: null }, { turn_id: 'x', seq: 2 }],
    ])
    sockets = installFakeSockets([
      ['delta', { text: 'ok' }, { turn_id: 'x', seq: 1 }],
      ['done', { ...BRIEF, question: null }, { turn_id: 'x', seq: 2 }],
    ])
    renderAt('/')
    expect(await screen.findByRole('heading', { name: 'Where do we start?' })).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: 'Show the timetable' }))

    await waitFor(() => expect(requests('/api/chats', 'POST')).toHaveLength(1))
    await waitFor(() => expect(sockets).toHaveLength(2))
    expect(sockets[0]?.sent).toEqual([{ ticket: 't' }, { term_id: 's5', action: greeting }])
    await waitFor(() =>
      expect(sockets[1]?.sent).toEqual([
        { ticket: 't' },
        { term_id: 's5', action: { question_id: 'next_step', option_ids: ['show_timetable'] } },
      ]),
    )
  })

  it('from the empty screen a typed message is sent after the greeting, with the term', async () => {
    sockets = installFakeSockets([['done', { ...BRIEF, question: null }, { turn_id: 'x', seq: 1 }]])
    renderAt('/')
    await screen.findByRole('heading', { name: 'Where do we start?' })
    await userEvent.type(await screen.findByRole('textbox'), 'Add INF361{Enter}')

    await waitFor(() => expect(sockets).toHaveLength(2))
    expect(sockets[0]?.sent).toEqual([{ ticket: 't' }, { term_id: 's5', action: greeting }])
    await waitFor(() =>
      expect(sockets[1]?.sent).toEqual([{ ticket: 't' }, { term_id: 's5', text: 'Add INF361' }]),
    )
  })

  it('every frame carries the term the pane shows, also after the student switches it', async () => {
    const live = liveSocket()
    renderAt('/c1')
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Semester' }), 's6')
    await waitFor(() => expect(requests('/api/plan?term=s6')).toHaveLength(1))

    await userEvent.type(screen.getByRole('textbox'), 'And this one?{Enter}')
    await waitFor(() =>
      expect(sockets[0]?.sent).toEqual([{ ticket: 't' }, { term_id: 's6', text: 'And this one?' }]),
    )
    v2Turn(live).emit('done', { ...BRIEF, question: null })
    live.close()
  })

  it('a click on a question card sends the action and the choice shows as the student side', async () => {
    const live = liveSocket()
    renderAt('/c1')
    await userEvent.click(await screen.findByRole('button', { name: 'Done: build the checklist' }))

    await waitFor(() =>
      expect(sockets[0]?.sent).toEqual([
        { ticket: 't' },
        { term_id: 's5', action: { question_id: 'next_step', option_ids: ['finalize'] } },
      ]),
    )
    // Once in the pane's own button, once as the student's side of the chat.
    expect(
      screen.getAllByText('Done: build the checklist').filter((el) => el.closest('.bg-muted')),
    ).toHaveLength(1)
    // The old question is gone while the answer comes.
    expect(screen.queryByRole('button', { name: 'Show the timetable' })).not.toBeInTheDocument()
    const reply = { ...BRIEF, id: 'm-3', text: 'Checklist is ready.', question: null }
    stored(reply)
    v2Turn(live).emit('done', reply)
    live.close()
    expect(await screen.findByText('Checklist is ready.')).toBeInTheDocument()
  })

  it('a plan event refreshes the pane without asking for the plan again, and chips point at the change', async () => {
    const live = liveSocket()
    renderAt('/c1')
    const meter = await screen.findByRole('meter')
    expect(meter).toHaveAttribute('aria-valuenow', String(MIDWAY.credits))
    expect(requests('/api/plan?term=s5')).toHaveLength(1)

    await userEvent.type(screen.getByRole('textbox'), 'Add the retake{Enter}')
    const turn = v2Turn(live)
    turn.emit('tool', { id: 'k1', name: 'edit_plan', status: 'running', note: '' })
    turn.emit('tool', { id: 'k1', name: 'edit_plan', status: 'ok', note: '' })
    turn.emit('plan', { term_id: 's5', version: AFTER.version, view: AFTER })
    turn.emit('delta', { text: 'Added INF271.' })
    await waitFor(() =>
      expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', String(AFTER.credits)),
    )
    expect(requests('/api/plan?term=s5')).toHaveLength(1)

    const reply = { ...BRIEF, id: 'm-4', text: 'Added INF271.', question: null }
    stored(reply)
    turn.emit('done', reply)
    live.close()
    const chip = await screen.findByRole('button', { name: 'Show in the plan: +INF271' })
    await userEvent.click(chip)
    await waitFor(() => expect(scrolled).toContain('plan-course-INF271'))
  })

  it('a ui event scrolls the pane to the timetable on desktop', async () => {
    const live = liveSocket()
    renderAt('/c1')
    await userEvent.click(await screen.findByRole('button', { name: 'Show the timetable' }))
    v2Turn(live).emit('ui', { action: 'show_timetable' })
    await waitFor(() => expect(scrolled).toContain('plan-timetable'))
    v2Turn(live).emit('done', { ...BRIEF, question: null })
    live.close()
  })

  it('a ui event switches a phone to the plan tab and brings the timetable into view', async () => {
    media(false)
    const live = liveSocket()
    renderAt('/c1')
    const tabs = await screen.findByRole('tablist', { name: 'View' })
    expect(within(tabs).getAllByRole('tab')).toHaveLength(2)
    expect(within(tabs).getByRole('tab', { name: 'Chat' })).toBeInTheDocument()
    // The plan has one warning (the unchosen elective): the tab says so.
    expect(await within(tabs).findByRole('tab', { name: /Plan.*1 open/ })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Semester plan' })).not.toBeInTheDocument()

    await userEvent.click(await screen.findByRole('button', { name: 'Show the timetable' }))
    v2Turn(live).emit('ui', { action: 'show_timetable' })
    expect(await screen.findByRole('region', { name: 'Semester plan' })).toBeInTheDocument()
    await waitFor(() => expect(scrolled).toContain('plan-timetable'))
    v2Turn(live).emit('done', { ...BRIEF, question: null })
    live.close()
  })

  it('stop closes the socket', async () => {
    liveSocket()
    renderAt('/c1')
    await userEvent.type(await screen.findByRole('textbox'), 'Long question{Enter}')
    await waitFor(() => expect(sockets[0]?.sent.length).toBe(2))
    await userEvent.click(screen.getByRole('button', { name: 'Stop answer' }))
    await waitFor(() => expect(sockets[0]?.readyState).toBe(3))
  })

  describe('flag off', () => {
    beforeEach(() => vi.stubEnv('VITE_PLANNER_V2', 'false'))

    it('keeps the v1 chat: no greeting, no term, no plan request, text frames as before', async () => {
      chats.c1 = { ...chatOf('c1'), title: 'Spring plan' }
      sockets = installFakeSockets([['done', { ...BRIEF, question: null }]])
      renderAt('/c1')
      expect(
        await screen.findByRole('heading', { name: 'What should we plan?' }),
      ).toBeInTheDocument()
      expect(sockets).toHaveLength(0)
      expect(requests('/api/terms')).toHaveLength(0)
      expect(requests('/api/plan?term=s5')).toHaveLength(0)

      await userEvent.click(screen.getByRole('button', { name: /Check my credits/ }))
      await waitFor(() =>
        expect(sockets[0]?.sent).toEqual([
          { ticket: 't' },
          { text: 'Check my credits against my limit' },
        ]),
      )
    })
  })
})
