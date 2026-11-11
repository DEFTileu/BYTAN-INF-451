import { useState } from 'react'

import { Button } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import type { Question, SendMessage } from '@/api/types'

/** A question the assistant needs answered. Continue sends the chosen labels and the option ids. */
export function QuestionCard({
  question,
  onAnswer,
}: {
  question: Question
  onAnswer: (payload: SendMessage) => void
}) {
  const [picked, setPicked] = useState<string[]>(() =>
    question.options[0] ? [question.options[0].id] : [],
  )
  const [skipped, setSkipped] = useState(false)
  if (skipped) return null

  const chosen = question.options.filter((o) => picked.includes(o.id))
  const toggle = (id: string) =>
    setPicked((cur) =>
      question.multi ? (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]) : [id],
    )

  return (
    <section
      aria-label="Question"
      className="anim-rise flex flex-col gap-3 rounded-2xl border border-line bg-surface-2 p-4"
    >
      <h3 className="text-[15px] font-semibold">{question.title}</h3>
      <div
        role={question.multi ? 'group' : 'radiogroup'}
        aria-label={question.title}
        className="flex flex-col gap-2"
      >
        {question.options.map((o) => {
          const on = picked.includes(o.id)
          return (
            <button
              key={o.id}
              type="button"
              role={question.multi ? 'checkbox' : 'radio'}
              aria-checked={on}
              onClick={() => toggle(o.id)}
              className={cn(
                'press flex min-h-[52px] items-center gap-3 rounded-xl bg-surface px-4 py-2 text-left',
                on ? 'border-[1.5px] border-accent' : 'border border-line',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-[1.5px]',
                  on ? 'border-accent' : 'border-fg-faint',
                )}
              >
                <span
                  className="h-2 w-2 rounded-full bg-accent transition-[transform,opacity] duration-200 ease-[var(--ease-out)]"
                  style={{ transform: on ? 'scale(1)' : 'scale(0.4)', opacity: on ? 1 : 0 }}
                />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">{o.label}</span>
                {o.meta && <span className="text-xs text-fg-muted">{o.meta}</span>}
              </span>
            </button>
          )
        })}
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={() => setSkipped(true)}>
          Skip
        </Button>
        <Button
          variant="primary"
          disabled={chosen.length === 0}
          onClick={() =>
            onAnswer({
              text: chosen.map((o) => o.label).join(', '),
              answer: { [question.id]: picked },
            })
          }
        >
          Continue
        </Button>
      </div>
    </section>
  )
}
