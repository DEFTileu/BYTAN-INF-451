import { vi } from 'vitest'

type Frame = [event: string, data: unknown]

/** A chat turn the test drives frame by frame. The next WebSocket the app opens is bound to it. */
export interface LiveSocket {
  emit: (event: string, data: unknown) => void
  close: () => void
}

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
    if (!('text' in frame)) return queueMicrotask(() => this.deliver('ready', {}))
    if (this.live) return this.live.flush()
    for (const [event, data] of FakeSocket.script) this.deliver(event, data)
    this.close()
  }

  deliver(event: string, data: unknown) {
    this.onmessage?.({ data: JSON.stringify({ event, data }) })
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

  emit = (event: string, data: unknown) => {
    this.buffered.push([event, data])
    this.flush()
  }

  close = () => {
    this.ended = true
    this.flush()
  }

  flush() {
    const socket = this.socket
    if (
      !socket ||
      !socket.sent.some((frame) => typeof frame === 'object' && frame && 'text' in frame)
    )
      return
    for (const [event, data] of this.buffered.splice(0)) socket.deliver(event, data)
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
