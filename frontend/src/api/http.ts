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
  init: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const response = await send(path, {
    method: init.method ?? 'GET',
    signal: init.signal,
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

type Frame = StreamEvent | { event: 'ready'; data: Record<string, never> }

/**
 * The open chat's WebSocket, reused for every turn. It connects on the first turn with a one-minute
 * ticket fetched over the normal API (which renews the session when needed; the socket may be on
 * another host than the site, so it cannot use cookies), and reconnects when it was closed. Closing
 * it during a turn stops that turn on the server, model call included.
 */
export class ChatSocket {
  private ws: WebSocket | null = null
  private ready: Promise<void> | null = null
  private frames: Frame[] = []
  private closed = true
  private wake: (() => void) | null = null
  private opened = false

  /** `onReconnect` fires when a socket that had been open before is opened again (v2 refetches the chat and the plan). */
  constructor(
    private readonly chatId: string,
    private readonly options: { planner?: boolean; onReconnect?: () => void } = {},
  ) {}

  /**
   * Yields one turn's events, ending with done or error; ends early if the socket closes. `T` is the
   * frame type: the v2 frames carry `turn_id` and `seq` next to `event` and `data`.
   */
  async *turn<T extends { event: string } = StreamEvent>(
    body: unknown,
    signal?: AbortSignal,
  ): AsyncGenerator<T> {
    if (signal?.aborted) return
    await this.connect()
    if (signal?.aborted || this.closed) return
    const abort = () => this.close()
    signal?.addEventListener('abort', abort)
    try {
      this.ws?.send(JSON.stringify(body))
      for (;;) {
        const frame = await this.next()
        if (!frame) return
        if (frame.event === 'ready') continue
        if (frame.event === 'error') noteFailure(frame.data)
        yield frame as unknown as T
        if (frame.event === 'done' || frame.event === 'error') return
      }
    } finally {
      signal?.removeEventListener('abort', abort)
    }
  }

  close() {
    this.closed = true
    this.ready = null
    if (this.ws && this.ws.readyState <= 1) this.ws.close()
    this.ws = null
    this.notify()
  }

  private connect(): Promise<void> {
    if (this.ready && !this.closed) return this.ready
    this.close()
    this.closed = false
    this.frames = []
    this.ready = (async () => {
      const chat = `/chats/${encodeURIComponent(this.chatId)}`
      const { ticket } = await api<{ ticket: string }>(`/api${chat}/socket`, {
        method: 'POST',
      })
      const path = this.options.planner ? `/api/planner${chat}/ws` : `/api${chat}/ws`
      const url = new URL(path, SOCKET_ORIGIN || window.location.href)
      if (!SOCKET_ORIGIN) url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      const ws = new WebSocket(url)
      this.ws = ws
      // In the first frame, not the URL: URLs land in access logs.
      ws.onopen = () => ws.send(JSON.stringify({ ticket }))
      ws.onmessage = (message: MessageEvent<string>) => {
        this.frames.push(JSON.parse(message.data) as Frame)
        this.notify()
      }
      ws.onclose = () => {
        if (this.ws === ws) {
          this.closed = true
          this.ready = null
        }
        this.notify()
      }
      const first = await this.next()
      if (first?.event === 'error') noteFailure(first.data)
      if (first?.event !== 'ready') {
        this.close()
        throw new ApiError(401, first?.event === 'error' ? first.data : undefined)
      }
      if (this.opened) this.options.onReconnect?.()
      this.opened = true
    })()
    this.ready.catch(() => this.close())
    return this.ready
  }

  private async next(): Promise<Frame | null> {
    for (;;) {
      const frame = this.frames.shift()
      if (frame) return frame
      if (this.closed) return null
      await new Promise<void>((resolve) => (this.wake = resolve))
    }
  }

  private notify() {
    this.wake?.()
    this.wake = null
  }
}
