import type { ApiErrorBody, StreamEvent } from '@/api/types'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiErrorBody | undefined,
  ) {
    super(body?.message ?? `Request failed with ${status}`)
  }
}

type SessionListener = () => void
const sessionListeners = new Set<SessionListener>()

/** Fires when the session can no longer be renewed. Returns the unsubscribe function. */
export function onSessionEnded(listener: SessionListener): () => void {
  sessionListeners.add(listener)
  return () => void sessionListeners.delete(listener)
}

/** Replaceable so a test can observe the SDU redirect; jsdom cannot navigate. */
export const navigation = { to: (url: string) => window.location.assign(url) }

const ENDING = new Set(['unauthenticated', 'refresh_invalid', 'sdu_session_expired'])

function endSession(body?: ApiErrorBody) {
  for (const listener of sessionListeners) listener()
  if (body?.error === 'sdu_session_expired') navigation.to('/login?error=sdu_expired')
}

function noteFailure(body: ApiErrorBody | undefined) {
  if (body && ENDING.has(body.error)) endSession(body)
}

async function failureBody(response: Response): Promise<ApiErrorBody | undefined> {
  const body = await response.json().catch(() => undefined)
  noteFailure(body)
  return body
}

let refreshing: Promise<boolean> | null = null

/** One refresh serves every request that failed at the same time. */
function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    const response = await fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => null)
    if (response?.ok) return true
    // A network failure also ends the session: the original 401 cannot be recovered.
    endSession(await response?.json().catch(() => undefined))
    return false
  })().finally(() => {
    refreshing = null
  })
  return refreshing
}

/** Sends the request; on `token_expired` renews the access cookie and sends it once more. */
async function send(path: string, init: RequestInit): Promise<Response> {
  const request = () => fetch(path, { credentials: 'same-origin', ...init })
  const response = await request()
  if (response.status !== 401) return response
  const body = (await response
    .clone()
    .json()
    .catch(() => undefined)) as ApiErrorBody | undefined
  if (body?.error !== 'token_expired' || !(await refresh())) return response
  return request()
}

export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const response = await send(path, {
    method: init.method ?? 'GET',
    headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  if (!response.ok) throw new ApiError(response.status, await failureBody(response))
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

/** POSTs `body` and yields each server-sent event until the stream closes. */
export async function* stream(
  path: string,
  body: unknown,
  signal?: AbortSignal,
): AsyncGenerator<StreamEvent> {
  const response = await send(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(body),
    signal,
  })
  if (!response.ok || !response.body) {
    throw new ApiError(response.status, await failureBody(response))
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += value
    let end = buffer.indexOf('\n\n')
    while (end !== -1) {
      const raw = buffer.slice(0, end)
      buffer = buffer.slice(end + 2)
      let event = 'message'
      let data = ''
      for (const line of raw.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        else if (line.startsWith('data:')) data += line.slice(5).trim()
      }
      if (data) {
        const parsed = JSON.parse(data)
        if (event === 'error') noteFailure(parsed)
        yield { event, data: parsed } as StreamEvent
      }
      end = buffer.indexOf('\n\n')
    }
  }
}
