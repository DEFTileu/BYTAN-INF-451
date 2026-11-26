import { useEffect, useRef } from 'react'

import type { ActionV2, MessageV2 } from '@/api/assistantV2'
import type { PlanView } from '@/api/types'
import type { PaneTarget } from '@/features/plan/focus'
import type { Lang } from '@/features/plan/types'
import { Composer } from '../Composer'
import { AssistantTurnV2 } from './AssistantTurnV2'
import type { ChangeChip } from './chips'
import { EmptyStateV2 } from './EmptyStateV2'
import { CHAT } from './strings'
import type { LiveTurnV2 } from './useChatStreamV2'

export interface ChatViewV2Props {
  messages: MessageV2[]
  live: LiveTurnV2 | null
  streaming: boolean
  /** The chips of the last finished turn, with the id of the message they belong to. */
  changes: { messageId: string; chips: ChangeChip[] } | null
  lang: Lang
  /** The plan the pane shows: the empty state's brief and the courses a card can link to. */
  view: PlanView | null
  /** The reason a message cannot be sent yet. */
  disabled?: string
  onSendText: (text: string) => void
  onAction: (action: ActionV2, said: string) => void
  onStep: (action: string, said: string) => void
  onStop: () => void
  onRetry: () => void
  onJump: (target: PaneTarget) => void
}

const BUBBLE =
  'ml-auto max-w-[80%] rounded-2xl rounded-br-sm bg-muted px-4 py-3 whitespace-pre-wrap md:max-w-[72%]'

/** The v2 conversation and its composer. The parent owns the stream; this only shows it. */
export function ChatViewV2({
  messages,
  live,
  streaming,
  changes,
  lang,
  view,
  disabled,
  onSendText,
  onAction,
  onStep,
  onStop,
  onRetry,
  onJump,
}: ChatViewV2Props) {
  const t = CHAT[lang]
  const bottom = useRef<HTMLDivElement>(null)
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant')?.id
  // The pane has a row for each course of the plan and each candidate it offers.
  const planCodes = new Set(
    [...(view?.courses ?? []), ...(view?.candidates ?? [])].map((c) => c.code),
  )
  // After a failed stream the chat is refetched, so the persisted user message is already shown.
  const last = messages[messages.length - 1]
  const echoed = last?.role === 'user' && last.text === live?.said

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [messages.length, live?.text.length, live?.tools.length, live?.cards.length])

  const empty = messages.length === 0 && !live
  const turn = { lang, planCodes, onAnswer: onAction, onJump }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-[800px] flex-col gap-7 px-4 py-8 sm:px-8">
          {empty && (
            <EmptyStateV2
              view={view}
              lang={lang}
              disabled={streaming || !!disabled}
              onStep={onStep}
            />
          )}
          {messages.map((m) => {
            if (m.role === 'user')
              return (
                <div key={m.id} className={BUBBLE}>
                  {m.text}
                </div>
              )
            // A question already answered leaves an empty reply (a click made it): nothing to show.
            const question = m.id === lastAssistant && !live ? m.question : null
            if (!m.text && !m.tools.length && !m.cards.length && !question) return null
            return (
              <AssistantTurnV2
                key={m.id}
                text={m.text}
                tools={m.tools}
                cards={m.cards}
                question={question}
                changes={changes?.messageId === m.id ? changes.chips : []}
                {...turn}
              />
            )
          })}
          {live && (
            <>
              {live.said && !echoed && <div className={BUBBLE}>{live.said}</div>}
              <AssistantTurnV2
                text={live.text}
                tools={live.tools}
                cards={live.cards}
                question={live.question}
                changes={live.changes}
                streaming={streaming}
                failed={live.status === 'error'}
                failure={live.error?.error === 'version_conflict' ? t.turn.stale : undefined}
                onRetry={onRetry}
                {...turn}
              />
            </>
          )}
          <div ref={bottom} />
        </div>
      </div>
      <Composer
        streaming={streaming}
        text={t.composer}
        disabled={disabled}
        onSend={onSendText}
        onStop={onStop}
      />
    </div>
  )
}
