import { vi } from 'vitest'

/** The v2 frames carry `turn_id` and `seq` next to `event` and `data`; v1 frames have neither. */
export interface FrameMeta {
  turn_id: string
  seq: number
}

type Frame = [event: string, data: unknown, meta?: FrameMeta]

/** A chat turn the test drives frame by frame. The next WebSocket the app opens is bound to it. */
export interface LiveSocket {
  emit: (event: string, data: unknown, meta?: FrameMeta) => void
  close: () => void
}

/** A message frame: v1 sends `text`, v2 sends `text` or `action`. The ticket frame has neither. */
const isMessage = (frame: unknown) =>
  typeof frame === 'object' && frame !== null && ('text' in frame || 'action' in frame)

class FakeSocket {
  static opened: FakeSocket[] = []
  static pending: Live[] = []
  /** Frames sent back by a socket that has no LiveSocket waiting for it. */
  static script: Frame[] = []

  readonly url: string
  readonly sent: unknown[] = []
  readyState = 0
  onopen: (() => void) | null = null
  onmessage: ((message: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  private live: Live | null

  constructor(url: string | URL) {
    this.url = String(url)
    FakeSocket.opened.push(this)
    this.live = FakeSocket.pending.shift() ?? null
    if (this.live) this.live.socket = this
    queueMicrotask(() => {
      this.readyState = 1
      this.onopen?.()
    })
  }

  send(raw: string) {
    const frame = JSON.parse(raw) as Record<string, unknown>
    this.sent.push(frame)
    // The greeting with the ticket: the server answers "ready" and waits for messages.
    if (!isMessage(frame)) return queueMicrotask(() => this.deliver('ready', {}))
    if (this.live) return this.live.flush()
    for (const [event, data, meta] of FakeSocket.script) this.deliver(event, data, meta)
    this.close()
  }

  deliver(event: string, data: unknown, meta?: FrameMeta) {
    this.onmessage?.({ data: JSON.stringify({ event, ...meta, data }) })
  }

  close() {
    if (this.readyState >= 2) return
    this.readyState = 3
    this.onclose?.()
  }
}

class Live implements LiveSocket {
  socket: FakeSocket | null = null
  private buffered: Frame[] = []
  private ended = false

  emit = (event: string, data: unknown, meta?: FrameMeta) => {
    this.buffered.push([event, data, meta])
    this.flush()
  }

  close = () => {
    this.ended = true
    this.flush()
  }

  flush() {
    const socket = this.socket
    if (!socket || !socket.sent.some(isMessage)) return
    for (const [event, data, meta] of this.buffered.splice(0)) socket.deliver(event, data, meta)
    if (this.ended) socket.close()
  }
}

/** Replaces the global WebSocket; returns every socket the app opened, in order. */
export function installFakeSockets(script: Frame[] = []): FakeSocket[] {
  FakeSocket.opened = []
  FakeSocket.pending = []
  FakeSocket.script = script
  vi.stubGlobal('WebSocket', FakeSocket)
  return FakeSocket.opened
}

/** Binds the next socket the app opens to frames the test emits. */
export function liveSocket(): LiveSocket {
  const live = new Live()
  FakeSocket.pending.push(live)
  return live
}

/**
 * Emits one v2 turn's frames: each gets the next `seq` of the turn. `again` sends the last frame a
 * second time with the same `seq`, as a server replaying after a reconnect would.
 */
export function v2Turn(live: LiveSocket, turnId = 'turn-1') {
  let seq = 0
  let last: [string, unknown, FrameMeta] | null = null
  return {
    emit(event: string, data: unknown) {
      last = [event, data, { turn_id: turnId, seq: ++seq }]
      live.emit(...last)
    },
    again() {
      if (last) live.emit(...last)
    },
  }
}
