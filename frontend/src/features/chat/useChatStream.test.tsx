import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { keys } from '@/api/queries'
import type { ToolTrace } from '@/api/types'
import { ASSISTANT_REPLY, VARIANT, chatFixture } from './fixtures'
import { useChatStream } from './useChatStream'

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

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })

const tool = (status: ToolTrace['status']): ToolTrace => ({
  id: 't1',
  name: 'build_timetable',
  status,
  note: status === 'running' ? 'placing 10 sections' : '3 variants',
})

let queue: Response[]
let fetchMock: ReturnType<typeof vi.fn>
let qc: QueryClient

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={qc}>{children}</QueryClientProvider>
)

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  qc.setQueryData(keys.chat('c1'), chatFixture('c1'))
  queue = []
  fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('/messages')) {
      const next = queue.shift()
      if (!next) throw new Error('no stream queued')
      return next
    }
    if (url === '/api/chats/c1') return json(chatFixture('c1', [ASSISTANT_REPLY]))
    if (url === '/api/chats') return json([])
    throw new Error(`unexpected ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useChatStream', () => {
  it('streams a tool, its text, the variants, then persists the turn on done', async () => {
    const sse = liveStream()
    queue.push(sse.response)
    const { result } = renderHook(() => useChatStream('c1'), { wrapper })

    act(() => result.current.send({ text: 'Build my timetable' }))
    expect(result.current.streaming).toBe(true)
    expect(result.current.live?.payload.text).toBe('Build my timetable')

    sse.emit('tool', tool('running'))
    await waitFor(() => expect(result.current.live?.tools).toEqual([tool('running')]))

    // The same id replaces its row in place.
    sse.emit('tool', tool('ok'))
    await waitFor(() => expect(result.current.live?.tools).toEqual([tool('ok')]))

    sse.emit('delta', { text: 'All four courses ' })
    sse.emit('delta', { text: 'are open.' })
    await waitFor(() => expect(result.current.live?.text).toBe('All four courses are open.'))

    sse.emit('variants', { variants: [VARIANT] })
    await waitFor(() => expect(result.current.live?.variants).toEqual([VARIANT]))

    sse.emit('done', ASSISTANT_REPLY)
    sse.close()
    await waitFor(() => expect(result.current.live).toBeNull())

    const sent = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/messages'))
    expect(JSON.parse((sent?.[1] as RequestInit).body as string)).toEqual({
      text: 'Build my timetable',
    })

    const cached = qc.getQueryData<{ messages: { role: string; text: string }[] }>(keys.chat('c1'))
    expect(cached?.messages.slice(-2).map((m) => [m.role, m.text])).toEqual([
      ['user', 'Build my timetable'],
      ['assistant', 'Here is a plan.'],
    ])
    expect(result.current.streaming).toBe(false)
  })

  it('keeps the message and offers a retry when the stream errors', async () => {
    const first = liveStream()
    const second = liveStream()
    queue.push(first.response, second.response)
    const { result } = renderHook(() => useChatStream('c1'), { wrapper })

    act(() => result.current.send({ text: 'Am I eligible for INF351?' }))
    first.emit('error', { error: 'llm_unavailable', message: 'down' })
    first.close()
    await waitFor(() => expect(result.current.live?.status).toBe('error'))
    expect(result.current.live?.payload.text).toBe('Am I eligible for INF351?')

    act(() => result.current.retry())
    await waitFor(() => expect(result.current.streaming).toBe(true))
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/messages'))).toHaveLength(
      2,
    )

    second.emit('done', ASSISTANT_REPLY)
    second.close()
    await waitFor(() => expect(result.current.live).toBeNull())
  })

  it('stop aborts the request and drops the half-written turn', async () => {
    const sse = liveStream()
    queue.push(sse.response)
    const { result } = renderHook(() => useChatStream('c1'), { wrapper })

    act(() => result.current.send({ text: 'Compare' }))
    sse.emit('delta', { text: 'Partly' })
    await waitFor(() => expect(result.current.live?.text).toBe('Partly'))

    act(() => result.current.stop())
    await waitFor(() => expect(result.current.live).toBeNull())
  })
})
