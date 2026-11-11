import { BrandMark } from '@/components/ui/BrandMark'
import { Button } from '@/components/ui/primitives'
import { Icon } from '@/components/icons/Icon'
import type { Card, Question, SendMessage, ToolTrace } from '@/api/types'
import { CardView } from './cards/CardView'
import { type CardActions } from './cards/shared'
import { QuestionCard } from './QuestionCard'
import { ToolTraceList } from './ToolTraceList'

interface AssistantTurnProps extends CardActions {
  text: string
  tools: ToolTrace[]
  cards: Card[]
  question: Question | null
  /** The turn is still arriving: words animate in and the caret blinks. */
  streaming?: boolean
  failed?: boolean
  onRetry?: () => void
  onAnswer?: (payload: SendMessage) => void
}

/** Wraps each word so it can fade in as it arrives. Whitespace stays plain text. */
function Words({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\s+)/).map((part, i) =>
        /^\s*$/.test(part) ? (
          part
        ) : (
          <span key={i} className="anim-word inline-block">
            {part}
          </span>
        ),
      )}
    </>
  )
}

export function AssistantTurn({
  text,
  tools,
  cards,
  question,
  streaming = false,
  failed = false,
  onRetry,
  onAnswer,
  ...actions
}: AssistantTurnProps) {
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
        <ToolTraceList tools={tools} />
        {(text || streaming) && (
          <p className="leading-relaxed whitespace-pre-wrap">
            {streaming ? <Words text={text} /> : text}
            {streaming && <span aria-hidden="true" className="anim-caret" />}
          </p>
        )}
        {cards.map((card, i) => (
          <CardView key={i} card={card} {...actions} />
        ))}
        {question && onAnswer && !streaming && (
          <QuestionCard question={question} onAnswer={onAnswer} />
        )}
        {failed && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-xl bg-danger-bg px-4 py-3 text-danger-ink"
          >
            <span>The assistant didn't answer. Your message is kept</span>
            <Button variant="secondary" size="sm" onClick={onRetry}>
              <Icon name="retry" size={16} />
              Retry
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
