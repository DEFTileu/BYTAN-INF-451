import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { transferableAbortController } from 'node:util'

import { useAssistantChat } from './useAssistantChat'
import { client } from '@/api/generated/client.gen'
import { ACCOUNT_QUERY_KEY } from '@/features/auth/session'

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
    >
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  )
}

afterEach(() => vi.unstubAllGlobals())
beforeEach(() => {
  client.setConfig({ baseUrl: 'http://localhost:8000', credentials: 'include' })
  // Node's fetch Request needs a Node signal rather than jsdom's AbortSignal.
  vi.stubGlobal(
    'AbortController',
    class {
      constructor() {
        return transferableAbortController()
      }
    },
  )
})

describe('assistant SSE transport', () => {
  it('ignores a delayed authentication error from an unmounted account workspace', async () => {
    let reject: ((reason: unknown) => void) | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise((_, failure) => {
            reject = failure
          }),
      ),
    )
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    queryClient.setQueryData(ACCOUNT_QUERY_KEY, { id: 'old-account' })
    const { result, unmount } = renderHook(() => useAssistantChat('old-account'), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>{children}</MemoryRouter>
        </QueryClientProvider>
      ),
    })
    let pending: Promise<unknown> | undefined
    act(() => {
      pending = result.current.mutateAsync('Show quotas INF271').catch(() => undefined)
    })
    await waitFor(() => expect(reject).toBeDefined())
    unmount()
    queryClient.setQueryData(ACCOUNT_QUERY_KEY, { id: 'new-account' })
    queryClient.setQueryData(['private-new-account-data'], { saved: true })
    reject?.(new Error('old request failed'))
    await pending
    expect(queryClient.getQueryData(ACCOUNT_QUERY_KEY)).toEqual({ id: 'new-account' })
    expect(queryClient.getQueryData(['private-new-account-data'])).toEqual({ saved: true })
  })
  it('ends the SDU session and redirects on an SSE error without repeating the POST', async () => {
    const fetch = vi.fn(
      async () =>
        new Response(
          'event: status\ndata: {"event":"status"}\n\nevent: error\ndata: {"event":"error","http_status":401,"error":{"code":"sdu_session_expired","message":"Sign in again."}}\n\n',
        ),
    )
    vi.stubGlobal('fetch', fetch)
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    queryClient.setQueryData(ACCOUNT_QUERY_KEY, { id: 'synthetic-account' })
    queryClient.setQueryData(['profile'], { program: 'synthetic-program' })
    const { result } = renderHook(() => ({ chat: useAssistantChat(), location: useLocation() }), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>{children}</MemoryRouter>
        </QueryClientProvider>
      ),
    })
    await act(async () => {
      await expect(result.current.chat.mutateAsync('Show quotas INF451')).rejects.toMatchObject({
        code: 'sdu_session_expired',
        status: 401,
      })
    })
    expect(queryClient.getQueryData(ACCOUNT_QUERY_KEY)).toBeNull()
    expect(queryClient.getQueryData(['profile'])).toBeUndefined()
    expect(result.current.location.pathname).toBe('/login')
    expect(result.current.location.search).toContain('sdu_session_expired')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('shows progress before receiving the grounded result and includes cookies', async () => {
    let writer: ReadableStreamDefaultController<Uint8Array> | undefined
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        writer = controller
      },
    })
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () => new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }),
    )
    vi.stubGlobal('fetch', fetch)
    const { result } = renderHook(useAssistantChat, { wrapper })
    let pending: ReturnType<typeof result.current.mutateAsync> | undefined
    act(() => {
      pending = result.current.mutateAsync('Show quotas INF451')
    })
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
    const request = fetch.mock.calls[0]?.[0] as unknown as Request
    expect(request.credentials).toBe('include')
    act(() =>
      writer?.enqueue(
        new TextEncoder().encode(
          'event: status\ndata: {"event":"status","message":"Reading section data."}\n\n',
        ),
      ),
    )
    await waitFor(() => expect(result.current.progress).toBe('Reading section data.'))
    expect(result.current.isPending).toBe(true)
    act(() => {
      writer?.enqueue(
        new TextEncoder().encode(
          'event: result\ndata: {"event":"result","result":{"intent":"list_sections","status":"ok","reply":"Reported seats."}}\n\n',
        ),
      )
      writer?.close()
    })
    await act(async () => {
      expect((await pending)?.reply).toBe('Reported seats.')
    })
    expect(result.current.progress).toBe('')
  })

  it('reports an interrupted stream without retrying the paid POST', async () => {
    const fetch = vi.fn(async () => new Response('event: status\ndata: {"event":"status"}\n\n'))
    vi.stubGlobal('fetch', fetch)
    const { result } = renderHook(useAssistantChat, { wrapper })
    await act(async () => {
      await expect(result.current.mutateAsync('Show quotas INF451')).rejects.toMatchObject({
        code: 'stream_interrupted',
      })
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('preserves the API error code on HTTP failure', async () => {
    const fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ error: { code: 'data_unavailable', message: 'Model unavailable.' } }),
          { status: 503 },
        ),
    )
    vi.stubGlobal('fetch', fetch)
    const { result } = renderHook(useAssistantChat, { wrapper })
    await act(async () => {
      await expect(result.current.mutateAsync('Show quotas INF451')).rejects.toMatchObject({
        code: 'data_unavailable',
        status: 503,
      })
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['ru', 'Подключаюсь к BYTAN.'],
    ['kk', 'BYTAN-ға қосылып жатыр.'],
    ['en', 'Connecting to BYTAN.'],
  ] as const)('shows the wait text in %s using the turn language', async (language, text) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => undefined)),
    )
    const { result, unmount } = renderHook(useAssistantChat, { wrapper })
    act(() => {
      void result.current
        .mutateAsync({
          conversationId: 'chat-1',
          turn: { request_id: 'r1', revision: 1, message: 'hi', language },
        })
        .catch(() => undefined)
    })
    await waitFor(() => expect(result.current.progress).toBe(text))
    unmount()
  })

  it('falls back to the browser language for the wait text of a plain message', async () => {
    Object.defineProperty(navigator, 'languages', { configurable: true, value: ['kk-KZ'] })
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => undefined)),
    )
    const { result, unmount } = renderHook(useAssistantChat, { wrapper })
    act(() => {
      void result.current.mutateAsync('hello').catch(() => undefined)
    })
    await waitFor(() => expect(result.current.progress).toBe('BYTAN-ға қосылып жатыр.'))
    unmount()
    Object.defineProperty(navigator, 'languages', { configurable: true, value: ['ru-RU'] })
  })

  it.each([
    ['ru', 'Thinking about your request.', 'Обдумываю твой запрос.'],
    ['kk', 'Checking registration information.', 'Тіркелу деректері тексерілуде.'],
    [
      'ru',
      'Message saved. Checking your registration data.',
      'Сообщение сохранено. Проверяю твои учебные данные.',
    ],
    ['en', 'Checking your registration data.', 'Checking your registration data.'],
  ] as const)('localizes the known server status %s: %s', async (language, message, expected) => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            `event: status\ndata: ${JSON.stringify({ event: 'status', message })}\n\n`,
          ),
        )
      },
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { headers: { 'Content-Type': 'text/event-stream' } })),
    )
    const { result, unmount } = renderHook(useAssistantChat, { wrapper })
    act(() => {
      void result.current
        .mutateAsync({
          conversationId: 'chat-1',
          turn: { request_id: 'r1', revision: 1, message: 'hi', language },
        })
        .catch(() => undefined)
    })
    await waitFor(() => expect(result.current.progress).toBe(expected))
    unmount()
  })
})
