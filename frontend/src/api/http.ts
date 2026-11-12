import type { ApiErrorBody, StreamEvent } from '@/api/types'
import { setNotice } from '@/features/auth/notice'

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
  if (body?.error === 'sdu_session_expired') {
    setNotice('sdu_expired')
    navigation.to('/login')
  }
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

/**
 * Where chat sockets connect. In production the site's proxy (Vercel) cannot carry WebSockets, so
 * they go straight to the API host; in development the Vite proxy does.
 */
const SOCKET_ORIGIN =
  import.meta.env.VITE_SOCKET_ORIGIN ??
  (import.meta.env.PROD ? 'wss://api-bytan.javazhan.tech' : '')

/** One connection: sends `body` once open, yields each frame, ends when the server closes. */
async function* connect(
  path: string,
  body: unknown,
  signal?: AbortSignal,
): AsyncGenerator<StreamEvent> {
  if (signal?.aborted) return
  const url = new URL(path, SOCKET_ORIGIN || window.location.href)
  if (!SOCKET_ORIGIN) url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  const ws = new WebSocket(url)
  const frames: StreamEvent[] = []
  let closed = false
  let wake: (() => void) | null = null
  const notify = () => {
    wake?.()
    wake = null
  }
  ws.onopen = () => ws.send(JSON.stringify(body))
  ws.onmessage = (message: MessageEvent<string>) => {
    frames.push(JSON.parse(message.data) as StreamEvent)
    notify()
  }
  ws.onclose = () => {
    closed = true
    notify()
  }
  const abort = () => ws.close()
  signal?.addEventListener('abort', abort)
  try {
    for (;;) {
      const next = frames.shift()
      if (next) yield next
      else if (closed) return
      else await new Promise<void>((resolve) => (wake = resolve))
    }
  } finally {
    signal?.removeEventListener('abort', abort)
    if (ws.readyState <= 1) ws.close()
  }
}

/**
 * Runs one assistant turn over the chat's WebSocket and yields its events until done or error. The
 * socket authenticates with a one-minute ticket fetched over the normal API (which renews the
 * session when needed), because it may connect to another host than the site.
 */
export async function* socket(
  chatId: string,
  body: unknown,
  signal?: AbortSignal,
): AsyncGenerator<StreamEvent> {
  const { ticket } = await api<{ ticket: string }>(`/api/chats/${chatId}/socket`, {
    method: 'POST',
  })
  if (signal?.aborted) return
  // In the first frame, not the URL: URLs land in access logs.
  const first = { ...(body as object), ticket }
  for await (const event of connect(`/api/chats/${chatId}/ws`, first, signal)) {
    if (event.event === 'error') noteFailure(event.data)
    yield event
  }
}
