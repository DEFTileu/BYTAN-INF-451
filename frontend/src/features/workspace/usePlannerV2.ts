import { useCallback, useEffect, useRef, useState } from 'react'

import { GREETING, type UiAction } from '@/api/assistantV2'
import { usePlanView } from '@/api/plan'
import { scrollPaneTo, type PaneTarget } from '@/features/plan/focus'
import { usePlanTerm } from '@/features/plan/usePlanTerm'
import type { Language } from '@/api/types'
import { chatLang } from '@/features/chat/v2/strings'
import { useChatStreamV2 } from '@/features/chat/v2/useChatStreamV2'
import { useChatV2 } from '@/features/chat/v2/useChatV2'

interface Options {
  /** Whether the workspace is showing the v2 planner for this chat. */
  enabled: boolean
  chatId: string | undefined
  /** Historical chats use the shared semester plan. */
  planChatId: string | undefined
  language: Language | undefined
  /** Made from the empty screen, sent once after the greeting. */
  first: { text: string } | undefined
  /** `first` has been taken: the page may forget it. */
  onFirstTaken: () => void
  /** Bring the plan into view (on a phone, the plan tab). */
  onShowPlan: () => void
}

/**
 * The v2 chat's state on the workspace page: the term the pane and the chat share, the chat and its
 * live turn, the greeting a new chat opens with, and "show me that in the plan".
 */
export function usePlannerV2({
  enabled,
  chatId,
  planChatId,
  language,
  first,
  onFirstTaken,
  onShowPlan,
}: Options) {
  const lang = chatLang(language)
  const planTerm = usePlanTerm(enabled && !!chatId)
  const chat = useChatV2(chatId, enabled)
  const view = usePlanView(enabled && chat.data ? planTerm.term : undefined, planChatId)

  const [pending, setPending] = useState<{ chatId: string; target: PaneTarget } | null>(null)
  const target = pending?.chatId === chatId ? pending?.target : undefined
  const jump = useCallback(
    (target: PaneTarget) => {
      if (!chatId) return
      onShowPlan()
      setPending({ chatId, target })
    },
    [chatId, onShowPlan],
  )
  // The pane may not be on screen yet (a phone switching tabs): try again for a moment.
  useEffect(() => {
    if (!target) return
    let tries = 0
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      if (scrollPaneTo(target) || ++tries > 20) return setPending(null)
      timer = setTimeout(tick, 50)
    }
    timer = setTimeout(tick, 0)
    return () => clearTimeout(timer)
  }, [target])

  const stream = useChatStreamV2(enabled && chat.data ? chatId : undefined, {
    planChatId,
    term: planTerm.term,
    lang,
    onTerm: planTerm.select,
    onUi: (action: UiAction) => {
      if (action === 'show_timetable') jump({ kind: 'timetable' })
    },
  })
  const { send } = stream

  // A chat with no messages opens with the term's brief (the server answers the greeting from the
  // plan, with no model); whatever started the chat follows it.
  const opened = useRef<string | null>(null)
  useEffect(() => {
    if (!enabled || !chatId || !planTerm.term || !chat.data || opened.current === chatId) return
    const fresh = chat.data.messages.length === 0
    if (!fresh && !first) return
    opened.current = chatId
    if (first) onFirstTaken()
    void (async () => {
      if (fresh) {
        const end = await send({ action: { question_id: GREETING, option_ids: [] } }, null)
        if (end === 'stopped') return
      }
      if (first) void send({ text: first.text })
    })()
  }, [enabled, chatId, planTerm.term, chat.data, first, onFirstTaken, send])

  return {
    lang,
    planTerm,
    messages: chat.data?.messages ?? [],
    view: view.data ?? null,
    jump,
    jumping: target,
    ...stream,
  }
}
