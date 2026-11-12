import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, api, navigation, onSessionEnded, socket } from '@/api/http'
import { clearNotice, readNotice } from '@/features/auth/notice'
import { installFakeSockets, liveSocket } from '@/test/fakeSocket'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const expired = () => json({ error: 'token_expired', message: 'Expired.' }, 401)

const fetchMock = vi.fn()
const calls = (url: string) => fetchMock.mock.calls.filter(([called]) => called === url).length

let sessionEnded: ReturnType<typeof vi.fn>
let unsubscribe: () => void
let redirect: ReturnType<typeof vi.fn>
const realTo = navigation.to

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  sessionEnded = vi.fn()
  unsubscribe = onSessionEnded(sessionEnded)
  redirect = vi.fn()
  navigation.to = redirect
})

afterEach(() => {
  unsubscribe()
  navigation.to = realTo
  vi.unstubAllGlobals()
})

describe('api token renewal', () => {
  it('refreshes once on token_expired and retries the request', async () => {
    fetchMock
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(json({ ok: true }))
      .mockResolvedValueOnce(json({ id: '1' }))

    await expect(api('/api/auth/me')).resolves.toEqual({ id: '1' })

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/auth/me',
      '/api/auth/refresh',
      '/api/auth/me',
    ])
    expect(sessionEnded).not.toHaveBeenCalled()
  })

  it('shares one refresh between two requests that expire together', async () => {
    const seen = new Set<string>()
    fetchMock.mockImplementation(async (url: string) => {
      if (url === '/api/auth/refresh') {
        await new Promise((resolve) => setTimeout(resolve, 20))
        return json({ ok: true })
      }
      if (seen.has(url)) return json({ url })
      seen.add(url)
      return expired()
    })

    await expect(Promise.all([api('/api/a'), api('/api/b')])).resolves.toEqual([
      { url: '/api/a' },
      { url: '/api/b' },
    ])
    expect(calls('/api/auth/refresh')).toBe(1)
  })

  it('ends the session and throws the original 401 when the refresh fails', async () => {
    fetchMock
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(json({ error: 'refresh_invalid', message: 'Sign in again.' }, 401))

    const error = await api('/api/auth/me').catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).body?.error).toBe('token_expired')
    expect(calls('/api/auth/me')).toBe(1)
    expect(sessionEnded).toHaveBeenCalledTimes(1)
  })

  it('ends the session on an unauthenticated response without refreshing', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: 'unauthenticated', message: 'Sign in.' }, 401))

    await expect(api('/api/courses')).rejects.toBeInstanceOf(ApiError)

    expect(calls('/api/auth/refresh')).toBe(0)
    expect(sessionEnded).toHaveBeenCalledTimes(1)
  })

  it('redirects to the SDU sign-in page when the SDU session expired', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: 'sdu_session_expired', message: 'SDU.' }, 401))

    await expect(api('/api/me/profile')).rejects.toBeInstanceOf(ApiError)

    expect(sessionEnded).toHaveBeenCalledTimes(1)
    expect(redirect).toHaveBeenCalledWith('/login')
    expect(readNotice()).toBe('sdu_expired')
    clearNotice()
  })
})

describe('socket token renewal', () => {
  it('renews the cookie and reconnects when the first answer is token_expired', async () => {
    const sockets = installFakeSockets()
    const first = liveSocket()
    const second = liveSocket()
    first.emit('error', { error: 'token_expired', message: 'Access token expired' })
    first.close()
    second.emit('delta', { text: 'Hi' })
    second.emit('done', { chat_id: 'c1' })
    second.close()
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))

    const events = []
    for await (const event of socket('/api/chats/c1/ws', { text: 'x' })) {
      events.push(event)
    }

    expect(events).toEqual([
      { event: 'delta', data: { text: 'Hi' } },
      { event: 'done', data: { chat_id: 'c1' } },
    ])
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/auth/refresh'])
    expect(sockets.map((s) => s.sent)).toEqual([[{ text: 'x' }], [{ text: 'x' }]])
  })
})
