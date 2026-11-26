import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ChatV2, MessageV2, QuestionV2, ToolTraceV2 } from '@/api/assistantV2'
import { planKeys, storePlanView, usePlanView } from '@/api/plan'
import { keys } from '@/api/queries'
import type { PlanView } from '@/api/types'
import { fixtureView } from '@/features/plan/fixtures'
import { installFakeSockets, liveSocket, v2Turn } from '@/test/fakeSocket'
import { useChatStreamV2, type StreamOptions } from './useChatStreamV2'
import { useChatV2 } from './useChatV2'

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })

const REPLY: MessageV2 = {
  id: 'm-2',
  role: 'assistant',
  text: 'Added INF361.',
  term_id: 's5',
  plan_version: 4,
  tools: [],
  cards: [],
  question: null,
  created_at: '2027-08-20T09:30:00Z',
}

const emptyChat = (): ChatV2 => ({
  id: 'c1',
  title: 'New chat',
  messages: [],
  variants: [],
  saved: null,
})

const tool = (status: ToolTraceV2['status']): ToolTraceV2 => ({
  id: 'call-1',
  name: 'edit_plan',
  status,
  note: '',
})

const QUESTION: QuestionV2 = {
  id: 'choose_elective:INF3XX',
  purpose: 'choose_elective',
  ref: 'INF3XX',
  title: 'Which elective?',
  options: [
    { id: 'INF361', label: 'INF361 Machine Learning', meta: '' },
    { id: 'INF353', label: 'INF353 Information Security', meta: '' },
  ],
  multi: false,
}

const MIDWAY = fixtureView('midway')
/** The plan after the assistant added INF361: the next version, with that step as the last one. */
const AFTER: PlanView = {
  ...MIDWAY,
  version: MIDWAY.version + 1,
  credits: MIDWAY.credits + 4,
  last_step: {
    actor: 'assistant',
    summary: '+INF361',
    items: [{ code: 'add', params: { code: 'INF361' } }],
  },
}

let qc: QueryClient
let sockets: ReturnType<typeof installFakeSockets>
let fetchMock: ReturnType<typeof vi.fn>
let options: StreamOptions
const onTerm = vi.fn()
const onUi = vi.fn()

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={qc}>{children}</QueryClientProvider>
)

const mount = () => renderHook(() => useChatStreamV2('c1', options), { wrapper })
const requests = (path: string) => fetchMock.mock.calls.filter(([url]) => url === path)

beforeEach(() => {
  onTerm.mockClear()
  onUi.mockClear()
  options = { planChatId: 'c1', term: 's5', lang: 'ru', onTerm, onUi }
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  qc.setQueryData(keys.chat('c1'), emptyChat())
  qc.setQueryData(planKeys.view('s5', 'c1'), MIDWAY)
  sockets = installFakeSockets()
  fetchMock = vi.fn(async (url: string) => {
    if (String(url).endsWith('/socket')) return json({ ticket: 't' })
    if (url === '/api/chats/c1') return json(emptyChat())
    if (url === '/api/chats') return json([])
    if (url === '/api/planner/chats/c1/plan?term=s5') return json(MIDWAY)
    throw new Error(`unexpected ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useChatStreamV2', () => {
  it('sends text with the pane term and builds the turn from tool, delta, card and question', async () => {
    const live = liveSocket()
    const turn = v2Turn(live)
    const { result } = mount()

    act(() => void result.current.send({ text: 'Add INF361' }))
    expect(result.current.live?.said).toBe('Add INF361')

    turn.emit('tool', tool('running'))
    await waitFor(() => expect(result.current.live?.tools).toEqual([tool('running')]))
    // The same id turns into its result in place.
    turn.emit('tool', tool('ok'))
    await waitFor(() => expect(result.current.live?.tools).toEqual([tool('ok')]))

    turn.emit('delta', { text: 'Added ' })
    turn.emit('delta', { text: 'INF361.' })
    await waitFor(() => expect(result.current.live?.text).toBe('Added INF361.'))

    const card = { kind: 'issues', tool: 'show', ref: null, data: { issues: [] } } as const
    turn.emit('card', card)
    turn.emit('question', QUESTION)
    await waitFor(() => expect(result.current.live?.question).toEqual(QUESTION))
    expect(result.current.live?.cards).toEqual([card])

    expect(sockets[0]?.sent).toEqual([{ ticket: 't' }, { term_id: 's5', text: 'Add INF361' }])
  })

  it('a click sends the action with the term and shows the label as the student side', async () => {
    const live = liveSocket()
    const { result } = mount()

    act(
      () =>
        void result.current.send(
          { action: { question_id: 'choose_elective:INF3XX', option_ids: ['INF361'] } },
          'INF361',
        ),
    )
    await waitFor(() =>
      expect(sockets[0]?.sent).toEqual([
        { ticket: 't' },
        {
          term_id: 's5',
          action: { question_id: 'choose_elective:INF3XX', option_ids: ['INF361'] },
        },
      ]),
    )
    expect(result.current.live?.said).toBe('INF361')

    v2Turn(live).emit('done', REPLY)
    live.close()
    await waitFor(() => expect(result.current.live).toBeNull())
    const cached = qc.getQueryData<ChatV2>(keys.chat('c1'))
    expect(cached?.messages.map((m) => [m.role, m.text])).toEqual([
      ['user', 'INF361'],
      ['assistant', 'Added INF361.'],
    ])
  })

  it('the greeting is a click with no options and no student bubble', async () => {
    const live = liveSocket()
    const { result } = mount()

    act(
      () => void result.current.send({ action: { question_id: 'greeting', option_ids: [] } }, null),
    )
    await waitFor(() => expect(result.current.streaming).toBe(true))
    expect(result.current.live?.said).toBeNull()
    expect(sockets[0]?.sent).toEqual([
      { ticket: 't' },
      { term_id: 's5', action: { question_id: 'greeting', option_ids: [] } },
    ])

    v2Turn(live).emit('done', { ...REPLY, text: 'Fall 2027.' })
    live.close()
    await waitFor(() => expect(result.current.live).toBeNull())
    expect(qc.getQueryData<ChatV2>(keys.chat('c1'))?.messages.map((m) => m.role)).toEqual([
      'assistant',
    ])
  })

  it('sends nothing before the term is known', () => {
    options = { ...options, term: undefined }
    const { result } = mount()
    let sent: unknown
    act(() => {
      sent = result.current.send({ text: 'hi' })
    })
    expect(sent).toBeNull()
    expect(sockets).toHaveLength(0)
  })

  it('drops a frame it already has, by turn_id and seq', async () => {
    const live = liveSocket()
    const turn = v2Turn(live)
    const { result } = mount()

    act(() => void result.current.send({ text: 'Hello' }))
    turn.emit('delta', { text: 'One. ' })
    turn.again()
    turn.emit('delta', { text: 'Two.' })
    turn.again()
    // Another turn's frame with the same seq is not a repeat.
    live.emit('delta', { text: ' Three.' }, { turn_id: 'other', seq: 1 })
    await waitFor(() => expect(result.current.live?.text).toBe('One. Two. Three.'))
  })

  it('a plan event updates only its own chat cache without a request', async () => {
    const live = liveSocket()
    const turn = v2Turn(live)
    const other = planKeys.view('s5', 'c2')
    qc.setQueryData(other, MIDWAY)
    const { result } = mount()

    act(() => void result.current.send({ text: 'Add INF361' }))
    turn.emit('plan', { term_id: 's5', version: AFTER.version, view: AFTER })
    await waitFor(() => expect(qc.getQueryData(planKeys.view('s5', 'c1'))).toEqual(AFTER))
    expect(qc.getQueryData(other)).toEqual(MIDWAY)
    expect(qc.getQueryData(planKeys.view('s5'))).toBeUndefined()
    expect(requests('/api/planner/chats/c1/plan?term=s5')).toHaveLength(0)
  })

  it('a plan event older than the cached plan does not roll it back', async () => {
    const live = liveSocket()
    const turn = v2Turn(live)
    qc.setQueryData(planKeys.view('s5', 'c1'), { ...AFTER, version: AFTER.version + 2 })
    const { result } = mount()

    act(() => void result.current.send({ text: 'Add INF361' }))
    turn.emit('plan', { term_id: 's5', version: AFTER.version, view: AFTER })
    turn.emit('delta', { text: 'ok' })
    await waitFor(() => expect(result.current.live?.text).toBe('ok'))
    expect(qc.getQueryData<PlanView>(planKeys.view('s5', 'c1'))?.version).toBe(AFTER.version + 2)
  })

  it('keeps the socket update when an older plan request finishes late', async () => {
    const live = liveSocket()
    const turn = v2Turn(live)
    const key = planKeys.view('s5', 'c1')
    qc.removeQueries({ queryKey: key })
    const fallback = fetchMock.getMockImplementation()
    let finishGet: (response: Response) => void = () => {}
    fetchMock.mockImplementation((url: string) => {
      if (url === '/api/planner/chats/c1/plan?term=s5')
        return new Promise<Response>((resolve) => (finishGet = resolve))
      return fallback?.(url)
    })
    const { result } = renderHook(
      () => ({ stream: useChatStreamV2('c1', options), plan: usePlanView('s5', 'c1') }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.plan.isFetching).toBe(true))
    act(() => void result.current.stream.send({ text: 'Add INF361' }))
    turn.emit('plan', { term_id: 's5', version: AFTER.version, view: AFTER })
    await waitFor(() => expect(result.current.plan.data).toEqual(AFTER))

    await act(async () => finishGet(json(MIDWAY)))
    await waitFor(() => expect(result.current.plan.isFetching).toBe(false))
    expect(result.current.plan.data).toEqual(AFTER)
    turn.emit('done', REPLY)
    live.close()
    await waitFor(() => expect(result.current.stream.live).toBeNull())
  })

  it('compares the plan version at the cache write, after a request has returned', async () => {
    const latest = { ...AFTER, version: AFTER.version + 1 }
    const { result } = renderHook(() => usePlanView('s5', 'c1'), { wrapper })
    await waitFor(() => expect(result.current.isFetching).toBe(false))
    fetchMock.mockResolvedValueOnce(json(AFTER))
    const read = qc.getQueryData.bind(qc)
    const queryRead = vi.spyOn(qc, 'getQueryData').mockImplementationOnce((key) => {
      const data = read(key)
      queueMicrotask(() => storePlanView(qc, latest, 'c1'))
      return data
    })

    await act(async () => {
      await result.current.refetch()
    })
    expect(queryRead).toHaveBeenCalledWith(planKeys.view('s5', 'c1'))
    queryRead.mockRestore()
    expect(qc.getQueryData(planKeys.view('s5', 'c1'))).toEqual(latest)
    await waitFor(() => expect(result.current.data).toEqual(latest))
  })

  it('a plan event for another term moves the pane to it', async () => {
    const live = liveSocket()
    const turn = v2Turn(live)
    const { result } = mount()
    const spring = { ...fixtureView('preview') }

    act(
      () =>
        void result.current.send({ action: { question_id: 'choose_term', option_ids: ['s6'] } }),
    )
    turn.emit('plan', { term_id: 's6', version: spring.version, view: spring })
    await waitFor(() => expect(onTerm).toHaveBeenCalledWith('s6'))
    expect(qc.getQueryData(planKeys.view('s6', 'c1'))).toEqual(spring)
  })

  it('a ui event asks for the timetable', async () => {
    const live = liveSocket()
    const { result } = mount()
    act(() => void result.current.send({ text: 'Show it' }))
    v2Turn(live).emit('ui', { action: 'show_timetable' })
    await waitFor(() => expect(onUi).toHaveBeenCalledWith('show_timetable'))
  })

  it('keeps chips for the turn that changed the plan, on its message', async () => {
    const live = liveSocket()
    const turn = v2Turn(live)
    const { result } = mount()

    act(() => void result.current.send({ text: 'Add INF361' }))
    turn.emit('plan', { term_id: 's5', version: AFTER.version, view: AFTER })
    await waitFor(() =>
      expect(result.current.live?.changes.map((c) => c.label)).toEqual(['+INF361']),
    )

    turn.emit('done', REPLY)
    live.close()
    await waitFor(() => expect(result.current.live).toBeNull())
    expect(result.current.changes?.messageId).toBe('m-2')
    expect(result.current.changes?.chips.map((c) => c.label)).toEqual(['+INF361'])
  })

  it('a turn that changed nothing leaves no chips', async () => {
    const live = liveSocket()
    const turn = v2Turn(live)
    const { result } = mount()

    act(() => void result.current.send({ text: 'Hello' }))
    turn.emit('plan', { term_id: 's5', version: MIDWAY.version, view: MIDWAY })
    turn.emit('done', REPLY)
    live.close()
    await waitFor(() => expect(result.current.live).toBeNull())
    expect(result.current.changes).toBeNull()
  })

  it('an error keeps the message for a retry that sends the same frame', async () => {
    const first = liveSocket()
    const second = liveSocket()
    const { result } = mount()

    act(() => void result.current.send({ text: 'Add INF361' }))
    v2Turn(first).emit('error', { error: 'assistant_failed', message: 'down' })
    first.close()
    await waitFor(() => expect(result.current.live?.status).toBe('error'))
    expect(result.current.live?.error?.error).toBe('assistant_failed')

    act(() => result.current.retry())
    await waitFor(() => expect(result.current.streaming).toBe(true))
    expect(sockets).toHaveLength(2)
    expect(sockets[1]?.sent.at(-1)).toEqual({ term_id: 's5', text: 'Add INF361' })

    v2Turn(second).emit('done', REPLY)
    second.close()
    await waitFor(() => expect(result.current.live).toBeNull())
  })

  it('already_greeted ends the turn quietly', async () => {
    const live = liveSocket()
    const { result } = mount()

    let end: unknown
    act(() => {
      end = result.current.send({ action: { question_id: 'greeting', option_ids: [] } }, null)
    })
    v2Turn(live).emit('error', { error: 'already_greeted', message: 'already' })
    live.close()
    await expect(end).resolves.toBe('skipped')
    await waitFor(() => expect(result.current.live).toBeNull())
  })

  it('stop closes the socket and drops the half-written turn', async () => {
    const live = liveSocket()
    const { result } = mount()

    act(() => void result.current.send({ text: 'Compare' }))
    v2Turn(live).emit('delta', { text: 'Partly' })
    await waitFor(() => expect(result.current.live?.text).toBe('Partly'))

    act(() => result.current.stop())
    await waitFor(() => expect(result.current.live).toBeNull())
    expect(sockets[0]?.readyState).toBe(3)
  })

  it('reads the chat and the plan again when the socket comes back after a drop', async () => {
    const first = liveSocket()
    const second = liveSocket()
    // Something is showing the chat and the plan, as the workspace does: only those are refetched.
    const { result } = renderHook(
      () => ({
        stream: useChatStreamV2('c1', options),
        chat: useChatV2('c1', true),
        plan: usePlanView('s5', 'c1'),
      }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.plan.data).toBeDefined())
    await waitFor(() => expect(result.current.chat.data).toBeDefined())

    act(() => void result.current.stream.send({ text: 'One' }))
    v2Turn(first).emit('done', REPLY)
    first.close()
    await waitFor(() => expect(result.current.stream.live).toBeNull())
    await waitFor(() => expect(sockets).toHaveLength(1))

    // The server closed that socket; the next turn opens a new one, and that is a reconnect.
    // The first turn's own refetch has landed: initial load plus the one after done.
    await waitFor(() => expect(requests('/api/chats/c1')).toHaveLength(2))
    const chatBefore = requests('/api/chats/c1').length
    const planBefore = requests('/api/planner/chats/c1/plan?term=s5').length
    act(() => void result.current.stream.send({ text: 'Two' }))
    await waitFor(() => expect(sockets).toHaveLength(2))
    expect(sockets.map(({ url }) => new URL(url).pathname)).toEqual([
      '/api/planner/chats/c1/ws',
      '/api/planner/chats/c1/ws',
    ])
    expect(requests('/api/chats/c1/socket')).toHaveLength(2)
    await waitFor(() => expect(requests('/api/chats/c1').length).toBeGreaterThan(chatBefore))
    await waitFor(() =>
      expect(requests('/api/planner/chats/c1/plan?term=s5').length).toBeGreaterThan(planBefore),
    )

    v2Turn(second).emit('done', REPLY)
    second.close()
    await waitFor(() => expect(result.current.stream.live).toBeNull())
  })
})
