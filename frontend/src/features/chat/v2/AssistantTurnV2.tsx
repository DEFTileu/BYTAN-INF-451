import type { ActionV2, QuestionV2, SourceCard, ToolTraceV2 } from '@/api/assistantV2'
import { Icon } from '@/components/icons/Icon'
import { BrandMark } from '@/components/ui/BrandMark'
import { Button } from '@/components/ui/primitives'
import type { PaneTarget } from '@/features/plan/focus'
import type { Lang } from '@/features/plan/types'
import { Markdown } from '../Markdown'
import { QuestionCard } from '../QuestionCard'
import { ChangeChips } from './ChangeChips'
import type { ChangeChip } from './chips'
import { saidFor } from './nextSteps'
import { SourceCardView } from './SourceCards'
import { CHAT } from './strings'
import { ToolSummary } from './ToolSummary'

export interface TurnProps {
  text: string
  tools: ToolTraceV2[]
  cards: SourceCard[]
  question: QuestionV2 | null
  changes?: ChangeChip[]
  /** The turn is still arriving: the caret blinks. */
  streaming?: boolean
  failed?: boolean
  /** A reason for the failure the student can act on, instead of the general one. */
  failure?: string
  lang: Lang
  planCodes: ReadonlySet<string>
  onRetry?: () => void
  onAnswer: (action: ActionV2, said: string) => void
  onJump: (target: PaneTarget) => void
}

export function AssistantTurnV2({
  text,
  tools,
  cards,
  question,
  changes = [],
  streaming = false,
  failed = false,
  failure,
  lang,
  planCodes,
  onRetry,
  onAnswer,
  onJump,
}: TurnProps) {
  const t = CHAT[lang]
  return (
    <div className="flex gap-3 sm:gap-4">
      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-brand"
      >
        <BrandMark className="h-[22px]" />
      </span>
      <div
        className="flex min-w-0 flex-1 flex-col gap-3"
        aria-live={streaming ? 'polite' : undefined}
      >
        <ToolSummary tools={tools} t={t} />
        {(text || streaming) && (
          <div className="flex flex-col gap-2 leading-relaxed">
            <Markdown text={text} />
            {streaming && <span aria-hidden="true" className="anim-caret" />}
          </div>
        )}
        {cards.map((card, i) => (
          <SourceCardView
            key={`${card.kind}:${card.ref ?? ''}:${i}`}
            card={card}
            lang={lang}
            planCodes={planCodes}
            onJump={onJump}
          />
        ))}
        {changes.length > 0 && !streaming && <ChangeChips chips={changes} t={t} onJump={onJump} />}
        {question && !streaming && (
          <QuestionCard
            question={question}
            purpose={question.purpose}
            labels={{
              question: t.question.label,
              skip: t.question.skip,
              confirm: t.question.confirm,
            }}
            onPick={(ids) =>
              onAnswer(
                { question_id: question.id, option_ids: ids },
                ids.map((id) => saidFor(question, id)).join(', '),
              )
            }
          />
        )}
        {failed && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-xl bg-danger-bg px-4 py-3 text-danger-ink"
          >
            <span>{failure ?? t.turn.failed}</span>
            <Button variant="secondary" size="sm" onClick={onRetry}>
              <Icon name="retry" size={16} />
              {t.turn.retry}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
