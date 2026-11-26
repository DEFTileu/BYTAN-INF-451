import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import type {
  ActionV2,
  ChatV2,
  FrameV2,
  MessageV2,
  QuestionV2,
  SendMessageV2,
  SourceCard,
  ToolTraceV2,
  UiAction,
} from '@/api/assistantV2'
import { ChatSocket } from '@/api/http'
import { planKeys, storePlanView } from '@/api/plan'
import { keys } from '@/api/queries'
import type { ApiErrorBody, PlanView } from '@/api/types'
import type { Lang } from '@/features/plan/types'
import { changeChips, type ChangeChip } from './chips'

/** The turn being streamed, or the one that failed. Not persisted until `done`. */
export interface LiveTurnV2 {
  chatId: string
  payload: SendMessageV2
  /** The student's bubble: their text, or the label of the answer they clicked. The greeting has none. */
  said: string | null
  status: 'streaming' | 'error'
  tools: ToolTraceV2[]
  text: string
  cards: SourceCard[]
  question: QuestionV2 | null
  changes: ChangeChip[]
  error: ApiErrorBody | null
}

/** How a turn ended: `skipped` is a turn the server declined on purpose (the chat was greeted already). */
export type TurnEnd = 'done' | 'error' | 'stopped' | 'skipped'

export interface StreamOptions {
  /** Undefined for historical chats that still use the shared semester plan. */
  planChatId: string | undefined
  /** The term the plan pane shows: every frame carries it. Nothing is sent before it is known. */
  term: string | undefined
  lang: Lang
  /** A `plan` event for another term (the student chose one in a question) moves the pane there. */
  onTerm: (term: string) => void
  /** An interface action the server asks for: `show_timetable`. */
  onUi: (action: UiAction) => void
}

/** What the last finished turn changed in the plan, kept with the message that made it. */
interface Changes {
  chatId: string
  messageId: string
  chips: ChangeChip[]
}

interface Active {
  chatId: string
  controller: AbortController
}

function upsertTool(tools: ToolTraceV2[], tool: ToolTraceV2): ToolTraceV2[] {
  const i = tools.findIndex((t) => t.id === tool.id)
  if (i === -1) return [...tools, tool]
  return tools.map((t, j) => (j === i ? tool : t))
}

/**
 * Streams one v2 assistant turn for `chatId`: the planner socket uses the shared chat ticket. Each frame
 * is `{event, turn_id, seq, data}` and a click is an action, not text. A repeated `turn_id` + `seq` is
 * dropped. `plan` events go straight into the plan's cache, so the pane follows the turn live.
 */
export function useChatStreamV2(chatId: string | undefined, options: StreamOptions) {
  const qc = useQueryClient()
  const [turn, setTurn] = useState<LiveTurnV2 | null>(null)
  const [changes, setChanges] = useState<Changes | null>(null)
  const active = useRef<Active | null>(null)
  const last = useRef<{ chatId: string; payload: SendMessageV2; said: string | null } | null>(null)
  const sock = useRef<ChatSocket | null>(null)
  const sockChat = useRef<string | null>(null)
  const latest = useRef({ ...options, chatId })
  latest.current = { ...options, chatId }

  const socketFor = useCallback(
    (id: string, planChatId: string | undefined) => {
      if (sockChat.current !== id || !sock.current) {
        sock.current?.close()
        // A socket that dropped and came back may have missed frames: read the chat and the plan again.
        sock.current = new ChatSocket(id, {
          planner: true,
          onReconnect: () => {
            void qc.invalidateQueries({ queryKey: keys.chat(id) })
            void qc.invalidateQueries({ queryKey: planKeys.views(planChatId) })
          },
        })
        sockChat.current = id
      }
      return sock.current
    },
    [qc],
  )

  const run = useCallback(
    async (id: string, payload: SendMessageV2, said: string | null): Promise<TurnEnd> => {
      const { planChatId } = latest.current
      const controller = new AbortController()
      active.current = { chatId: id, controller }
      last.current = { chatId: id, payload, said }
      const isCurrent = () => active.current?.controller === controller
      const isShown = () => mounted.current && latest.current.chatId === id
      const patch = (fn: (t: LiveTurnV2) => LiveTurnV2) => {
        if (isCurrent()) setTurn((t) => (t && t.chatId === id ? fn(t) : t))
      }
      setTurn({
        chatId: id,
        payload,
        said,
        status: 'streaming',
        tools: [],
        text: '',
        cards: [],
        question: null,
        changes: [],
        error: null,
      })

      // The plan each term had when this turn began, to tell what the turn changed.
      const before = new Map<string, PlanView | null>()
      const planAt = (term: string) => {
        if (!before.has(term))
          before.set(term, qc.getQueryData<PlanView>(planKeys.view(term, planChatId)) ?? null)
        return before.get(term) ?? null
      }
      planAt(payload.term_id)

      const seen = new Set<string>()
      let done: MessageV2 | null = null
      let failure: ApiErrorBody | null = null
      let chips: ChangeChip[] = []
      let planTerm: string | null = null
      try {
        loop: for await (const ev of socketFor(id, planChatId).turn<FrameV2>(
          payload,
          controller.signal,
        )) {
          if (!isCurrent()) break
          if (ev.turn_id !== undefined && ev.seq !== undefined) {
            const key = `${ev.turn_id}:${ev.seq}`
            if (seen.has(key)) continue
            seen.add(key)
          }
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
            case 'plan': {
              const { term_id, view } = ev.data
              const base = planAt(term_id)
              storePlanView(qc, view, planChatId)
              if (isShown() && term_id !== latest.current.term) latest.current.onTerm(term_id)
              planTerm = term_id
              chips = changeChips(base, view, latest.current.lang)
              patch((t) => ({ ...t, changes: chips }))
              break
            }
            case 'ui':
              if (isShown()) latest.current.onUi(ev.data.action)
              break
            case 'done':
              done = ev.data
              break loop
            case 'error':
              failure = ev.data
              break loop
          }
        }
      } catch {
        // Stop closes the socket; a dropped connection ends the loop the same way. Both fall through.
      }

      if (!isCurrent()) return 'stopped'
      active.current = null
      if (!mounted.current) sock.current?.close()
      let end: TurnEnd
      if (done) {
        const persisted: MessageV2 = done
        qc.setQueryData<ChatV2>(
          keys.chat(id),
          (chat) =>
            chat && {
              ...chat,
              messages: [
                ...chat.messages,
                ...(said
                  ? [
                      {
                        id: `pending-${persisted.id}`,
                        role: 'user' as const,
                        text: said,
                        term_id: payload.term_id,
                        plan_version: null,
                        tools: [],
                        cards: [],
                        question: null,
                        created_at: persisted.created_at,
                      },
                    ]
                  : []),
                persisted,
              ],
            },
        )
        setChanges(chips.length > 0 ? { chatId: id, messageId: persisted.id, chips } : null)
        setTurn(null)
        end = 'done'
      } else if (controller.signal.aborted) {
        setTurn(null)
        end = 'stopped'
      } else if (failure?.error === 'already_greeted') {
        setTurn(null)
        end = 'skipped'
      } else {
        setTurn((t) => (t && t.chatId === id ? { ...t, status: 'error', error: failure } : t))
        // The server may have applied changes before the connection went: show what it holds.
        void qc.invalidateQueries({
          queryKey: planKeys.view(planTerm ?? payload.term_id, planChatId),
        })
        end = 'error'
      }
      void qc.invalidateQueries({ queryKey: keys.chat(id) })
      void qc.invalidateQueries({ queryKey: keys.chats })
      return end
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
    setChanges(null)
  }, [chatId])

  // Leaving closes the socket, but never under a running turn.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (!active.current) sock.current?.close()
    }
  }, [])

  /** Sends text, or a click. Null when nothing can go now: no chat, no term yet, or a turn is running. */
  const send = useCallback(
    (
      body: { text: string } | { action: ActionV2 },
      said?: string | null,
    ): Promise<TurnEnd> | null => {
      const term = latest.current.term
      if (
        !chatId ||
        chatId !== latest.current.chatId ||
        !mounted.current ||
        !term ||
        active.current
      )
        return null
      const payload = { term_id: term, ...body } as SendMessageV2
      return run(chatId, payload, said === undefined ? (payload.text ?? null) : said)
    },
    [chatId, run],
  )

  const retry = useCallback(() => {
    const again = last.current
    if (again && again.chatId === latest.current.chatId && !active.current)
      void run(again.chatId, again.payload, again.said)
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
  const shownChanges = changes && changes.chatId === chatId ? changes : null
  return { live, streaming: live?.status === 'streaming', changes: shownChanges, send, retry, stop }
}
