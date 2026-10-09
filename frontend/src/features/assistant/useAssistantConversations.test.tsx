import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { transferableAbortController } from 'node:util'
import type { ReactNode } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { client } from '@/api/generated/client.gen'
import type {
  AssistantConversationRead,
  AssistantDraftRead,
  AssistantTurnRequest,
} from '@/api/generated'
import { useAssistantConversations } from './useAssistantConversations'

const draft = { id: 'd'.repeat(32), revision: 4 } as AssistantDraftRead
let saved: AssistantConversationRead
let executions: number
let submissions: AssistantTurnRequest[]
let interruptDelivery: boolean

function mount(withLocation = false) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  queryClient.setQueryData(['auth', 'account'], { id: 'synthetic-owner' })
  return renderHook(
    () => {
      const chats = useAssistantConversations('synthetic-owner', true)
      const location = useLocation()
      return { ...chats, location: withLocation ? location : undefined }
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>{children}</MemoryRouter>
        </QueryClientProvider>
      ),
    },
  )
}

beforeEach(() => {
  client.setConfig({ baseUrl: 'http://localhost:8000', credentials: 'include' })
  vi.stubGlobal(
    'AbortController',
    class {
      constructor() {
        return transferableAbortController()
      }
    },
  )
  saved = {
    id: 'c'.repeat(32),
    draft_id: draft.id,
    title: 'Saved chat',
    revision: 1,
    updated_at: '2026-10-07T00:00:00Z',
    data_source: 'fixture',
    turns: [],
  }
  executions = 0
  submissions = []
  interruptDelivery = false
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const request = input
      const path = new URL(request.url).pathname
      if (request.method === 'PATCH' && path.endsWith(saved.id)) {
        const body = (await request.json()) as { revision: number; title: string }
        if (body.revision !== saved.revision)
          return Response.json(
            { error: { code: 'conversation_revision_conflict' } },
            { status: 409 },
          )
        saved.title = body.title
        saved.revision += 1
        return Response.json({ ...saved, turns: undefined })
      }
      if (request.method === 'POST' && path.endsWith('/turns/stream')) {
        const body = (await request.json()) as AssistantTurnRequest
        submissions.push(body)
        let turn = saved.turns.find((item) => item.request_id === body.request_id)
        if (!turn) {
          executions += 1
          saved.revision += 1
          turn = {
            id: body.request_id,
            request_id: body.request_id,
            sequence: saved.revision,
            message: body.message ?? '',
            action: body.action,
            tool: body.tool,
            answer: body.answer,
            status: 'completed',
            draft_revision: draft.revision,
            created_at: '2026-10-07T00:00:00Z',
            result: {
              intent: 'list_sections',
              status: 'ok',
              reply: 'Reported seats.',
              course_codes: ['INF271'],
            },
          }
          saved.turns.push(turn)
        }
        if (interruptDelivery) {
          interruptDelivery = false
          return new Response('event: status\ndata: {"event":"status"}\n\n')
        }
        return new Response(
          `event: result\ndata: ${JSON.stringify({ event: 'result', result: turn.result })}\n\n`,
        )
      }
      return Response.json(path.endsWith('/conversations') ? { items: [saved] } : saved)
    }),
  )
})

it('removes a deleted chat from cache before a slow list refresh can restore its URL', async () => {
  let finishList: (() => void) | undefined
  const initialFetch = globalThis.fetch
  let deleted = false
  const deletedId = saved.id
  const survivor = { ...saved, id: 'b'.repeat(32), draft_id: 'e'.repeat(32), title: 'Other chat' }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const request = input
      const path = new URL(request.url).pathname
      if (request.method === 'DELETE') {
        deleted = true
        return new Response(null, { status: 204 })
      }
      if (path.endsWith('/conversations')) {
        if (deleted)
          await new Promise<void>((resolve) => {
            finishList = resolve
          })
        return Response.json({ items: deleted ? [survivor] : [saved, survivor] })
      }
      if (path.endsWith(survivor.id)) return Response.json(survivor)
      return initialFetch(input)
    }),
  )
  const { result } = mount(true)
  await waitFor(() => expect(result.current.location?.search).toContain(deletedId))
  let deletion: Promise<unknown> | undefined
  act(() => {
    deletion = result.current.remove(deletedId)
  })
  await waitFor(() => expect(finishList).toBeDefined())
  await waitFor(() => expect(result.current.location?.search).toContain('chat=new'))
  expect(result.current.location?.search).toContain(draft.id)
  expect(result.current.location?.search).not.toContain(deletedId)
  act(() => finishList?.())
  await act(async () => {
    await deletion
  })
  await waitFor(() => expect(result.current.summaries).toHaveLength(1))
  expect(result.current.activeId).toBeUndefined()
  expect(result.current.location?.search).not.toContain(deletedId)
})
afterEach(() => vi.unstubAllGlobals())

it('restores server history with a new query cache after unmount', async () => {
  const first = mount()
  await waitFor(() => expect(first.result.current.activeId).toBe(saved.id))
  await act(async () => {
    await first.result.current.send('Show quotas INF271', draft)
  })
  expect(first.result.current.turns[0]?.message).toBe('Show quotas INF271')
  first.unmount()
  const reloaded = mount()
  await waitFor(() => expect(reloaded.result.current.turns).toHaveLength(1))
  expect(reloaded.result.current.turns[0]?.result?.reply).toBe('Reported seats.')
  expect(reloaded.result.current.draftId).toBe(draft.id)
  expect(executions).toBe(1)
})

it('uses the new revision when sending after renaming a chat', async () => {
  const { result } = mount()
  await waitFor(() => expect(result.current.activeId).toBe(saved.id))
  await waitFor(() => expect(result.current.turns).toHaveLength(0))
  const item = result.current.summaries[0]
  expect(item).toBeDefined()
  if (!item) return
  await act(async () => {
    await result.current.rename(item, 'Registration questions')
  })
  expect(saved.title).toBe('Registration questions')
  await waitFor(() => expect(result.current.summaries[0]?.title).toBe('Registration questions'))
  expect(result.current.summaries[0]?.revision).toBe(2)
  await act(async () => {
    await result.current.send('Show quotas INF271', draft)
  })
  expect(submissions[0]?.revision).toBe(2)
  expect(executions).toBe(1)
})

it('reuses the request UUID after losing the final event, then gives a new turn a new UUID', async () => {
  interruptDelivery = true
  const { result } = mount()
  await waitFor(() => expect(result.current.loading).toBe(false))
  await act(async () => {
    await expect(result.current.send('Show quotas INF271', draft)).rejects.toMatchObject({
      code: 'stream_interrupted',
    })
  })
  expect(result.current.turns[0]?.status).toBe('completed')
  await act(async () => {
    await result.current.send('Show quotas INF271', draft)
  })
  expect(submissions[0]?.request_id).toBe(submissions[1]?.request_id)
  expect(submissions[1]?.revision).toBe(2)
  expect(executions).toBe(1)
  expect(saved.turns).toHaveLength(1)
  await act(async () => {
    await result.current.send('Show quotas INF271', draft)
  })
  expect(submissions[2]?.request_id).not.toBe(submissions[0]?.request_id)
  expect(executions).toBe(2)
  expect(submissions[0]).not.toHaveProperty('course_codes')
  expect(submissions[0]).not.toHaveProperty('section_ids')
})

it('retries a tool with the same identity after interruption and persists its action after reload', async () => {
  interruptDelivery = true
  const view = mount()
  await waitFor(() => expect(view.result.current.loading).toBe(false))
  const payload = { action: 'run_tool', tool: 'check_draft', language: 'ru' } as const
  await act(async () => {
    await expect(view.result.current.send('', draft, payload)).rejects.toMatchObject({
      code: 'stream_interrupted',
    })
  })
  await act(async () => {
    await view.result.current.send('', draft, payload)
  })
  expect(submissions[0]?.request_id).toBe(submissions[1]?.request_id)
  expect(submissions[1]).toMatchObject({ ...payload, revision: 2 })
  expect(submissions[1]).not.toHaveProperty('message')
  expect(submissions[1]).not.toHaveProperty('answer')
  expect(submissions[1]).not.toHaveProperty('section_ids')
  expect(executions).toBe(1)
  view.unmount()
  const reloaded = mount()
  await waitFor(() => expect(reloaded.result.current.turns).toHaveLength(1))
  expect(reloaded.result.current.turns[0]).toMatchObject({
    action: 'run_tool',
    tool: 'check_draft',
  })
})

it('gives a different tool a new identity after a failed request and after reloading a failed turn', async () => {
  interruptDelivery = true
  const view = mount()
  await waitFor(() => expect(view.result.current.loading).toBe(false))
  await act(async () => {
    await expect(
      view.result.current.send('', draft, { action: 'run_tool', tool: 'check_draft' }),
    ).rejects.toMatchObject({ code: 'stream_interrupted' })
  })
  await act(async () => {
    await view.result.current.send('', draft, { action: 'run_tool', tool: 'list_courses' })
  })
  expect(submissions[0]?.request_id).not.toBe(submissions[1]?.request_id)
  const lastTurn = saved.turns.at(-1)
  if (!lastTurn) throw new Error('Expected a saved tool turn')
  lastTurn.status = 'failed'
  view.unmount()
  const reloaded = mount()
  await waitFor(() => expect(reloaded.result.current.turns).toHaveLength(2))
  await act(async () => {
    await reloaded.result.current.send('', draft, { action: 'run_tool', tool: 'check_eligibility' })
  })
  expect(submissions[2]?.request_id).not.toBe(submissions[1]?.request_id)
  expect(executions).toBe(3)
})
