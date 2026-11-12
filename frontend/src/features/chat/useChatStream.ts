import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { ChatSocket } from '@/api/http'
import { keys } from '@/api/queries'
import type { Card, Chat, Message, Question, SendMessage, ToolTrace, Variant } from '@/api/types'

/** The turn being streamed, or the one that failed. Not persisted until `done`. */
export interface LiveTurn {
  chatId: string
  payload: SendMessage
  status: 'streaming' | 'error'
  tools: ToolTrace[]
  text: string
  cards: Card[]
  question: Question | null
  variants: Variant[] | null
}

interface Active {
  chatId: string
  controller: AbortController
}

function upsertTool(tools: ToolTrace[], tool: ToolTrace): ToolTrace[] {
  const i = tools.findIndex((t) => t.id === tool.id)
  if (i === -1) return [...tools, tool]
  return tools.map((t, j) => (j === i ? tool : t))
}

/**
 * Streams one assistant turn for `chatId`. The user's bubble and the answer stay local until the
 * `done` event, which appends both to the cached chat. Retry resends the same payload.
 */
export function useChatStream(chatId: string | undefined) {
  const qc = useQueryClient()
  const [turn, setTurn] = useState<LiveTurn | null>(null)
  const active = useRef<Active | null>(null)
  const last = useRef<{ chatId: string; payload: SendMessage } | null>(null)
  const sock = useRef<ChatSocket | null>(null)
  const sockChat = useRef<string | null>(null)
  const socketFor = useCallback((id: string) => {
    if (sockChat.current !== id || !sock.current) {
      sock.current?.close()
      sock.current = new ChatSocket(id)
      sockChat.current = id
    }
    return sock.current
  }, [])

  const run = useCallback(
    async (id: string, payload: SendMessage) => {
      const controller = new AbortController()
      active.current = { chatId: id, controller }
      last.current = { chatId: id, payload }
      const isCurrent = () => active.current?.controller === controller
      const patch = (fn: (t: LiveTurn) => LiveTurn) => {
        if (isCurrent()) setTurn((t) => (t && t.chatId === id ? fn(t) : t))
      }
      setTurn({
        chatId: id,
        payload,
        status: 'streaming',
        tools: [],
        text: '',
        cards: [],
        question: null,
        variants: null,
      })

      let done: Message | null = null
      try {
        loop: for await (const ev of socketFor(id).turn(payload, controller.signal)) {
          if (!isCurrent()) break
          switch (ev.event) {
            case 'tool':
              patch((t) => ({ ...t, tools: upsertTool(t.tools, ev.data) }))
              break
            case 'delta':
              patch((t) => ({ ...t, text: t.text + ev.data.text }))
              break
            case 'card':
              patch((t) => ({ ...t, cards: [...t.cards, ev.data] }))
              break
            case 'question':
              patch((t) => ({ ...t, question: ev.data }))
              break
            case 'variants':
              patch((t) => ({ ...t, variants: ev.data.variants }))
              break
            case 'done':
              done = ev.data
              break loop
            case 'error':
              break loop
          }
        }
      } catch {
        // Stop closes the socket; a dropped connection ends the loop the same way. Both fall through.
      }

      if (!isCurrent()) return
      active.current = null
      if (!mounted.current) sock.current?.close()
      if (done) {
        const persisted: Message = done
        qc.setQueryData<Chat>(
          keys.chat(id),
          (chat) =>
            chat && {
              ...chat,
              messages: [
                ...chat.messages,
                {
                  id: `pending-${persisted.id}`,
                  role: 'user',
                  text: payload.text,
                  tools: [],
                  cards: [],
                  question: null,
                  created_at: persisted.created_at,
                },
                persisted,
              ],
            },
        )
        setTurn(null)
      } else if (controller.signal.aborted) {
        setTurn(null)
      } else {
        setTurn((t) => (t && t.chatId === id ? { ...t, status: 'error' } : t))
      }
      void qc.invalidateQueries({ queryKey: keys.chat(id) })
      void qc.invalidateQueries({ queryKey: keys.chats })
    },
    [qc, socketFor],
  )

  // Switching chats cancels the stream and drops its half-built turn. Keyed on the id, not on
  // unmount: StrictMode runs cleanups on mount, which would kill the first message of a new chat.
  const shownChat = useRef(chatId)
  useEffect(() => {
    if (shownChat.current === chatId) return
    shownChat.current = chatId
    active.current?.controller.abort()
    active.current = null
    sock.current?.close()
    setTurn(null)
  }, [chatId])

  // Leaving closes the socket, but never under a running turn: StrictMode runs this cleanup right
  // after mount, while the first message of a new chat may be connecting.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (!active.current) sock.current?.close()
    }
  }, [])

  const send = useCallback(
    (payload: SendMessage) => {
      if (!chatId || active.current) return
      void run(chatId, payload)
    },
    [chatId, run],
  )

  const retry = useCallback(() => {
    if (last.current && !active.current) void run(last.current.chatId, last.current.payload)
  }, [run])

  // Finalise here instead of waiting for the reader: an aborted body is not guaranteed to error.
  const stop = useCallback(() => {
    const current = active.current
    if (!current) return
    active.current = null
    current.controller.abort()
    setTurn(null)
    void qc.invalidateQueries({ queryKey: keys.chat(current.chatId) })
  }, [qc])

  const live = turn && turn.chatId === chatId ? turn : null
  return { live, streaming: live?.status === 'streaming', send, retry, stop }
}
