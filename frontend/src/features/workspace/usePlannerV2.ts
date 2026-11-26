import { useCallback, useEffect, useRef, useState } from 'react'

import { GREETING, type ActionV2, type UiAction } from '@/api/assistantV2'
import { usePlanView } from '@/api/plan'
import { scrollPaneTo, type PaneTarget } from '@/features/plan/focus'
import { usePlanTerm } from '@/features/plan/usePlanTerm'
import type { Language } from '@/api/types'
import { chatLang } from '@/features/chat/v2/strings'
import { useChatStreamV2 } from '@/features/chat/v2/useChatStreamV2'
import { useChatV2 } from '@/features/chat/v2/useChatV2'

/** What starts a chat made from the empty screen: the student's text, or a button they pressed. */
export type FirstTurn = { text: string } | { action: ActionV2; said: string }

interface Options {
  /** VITE_PLANNER_V2: off, every hook here is inert and sends nothing. */
  enabled: boolean
  chatId: string | undefined
  language: Language | undefined
  /** Made from the empty screen, sent once after the greeting. */
  first: FirstTurn | undefined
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
  language,
  first,
  onFirstTaken,
  onShowPlan,
}: Options) {
  const lang = chatLang(language)
  const planTerm = usePlanTerm(enabled)
  const chat = useChatV2(chatId, enabled)
  const view = usePlanView(enabled ? planTerm.term : undefined)

  const [pending, setPending] = useState<PaneTarget | null>(null)
  const jump = useCallback(
    (target: PaneTarget) => {
      onShowPlan()
      setPending(target)
    },
    [onShowPlan],
  )
  // The pane may not be on screen yet (a phone switching tabs): try again for a moment.
  useEffect(() => {
    if (!pending) return
    let tries = 0
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      if (scrollPaneTo(pending) || ++tries > 20) return setPending(null)
      timer = setTimeout(tick, 50)
    }
    timer = setTimeout(tick, 0)
    return () => clearTimeout(timer)
  }, [pending])

  const stream = useChatStreamV2(chatId, {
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
      if (first)
        void send(
          'text' in first ? { text: first.text } : { action: first.action },
          'text' in first ? first.text : first.said,
        )
    })()
  }, [enabled, chatId, planTerm.term, chat.data, first, onFirstTaken, send])

  return {
    lang,
    planTerm,
    messages: chat.data?.messages ?? [],
    view: view.data ?? null,
    jump,
    jumping: pending,
    ...stream,
  }
}
