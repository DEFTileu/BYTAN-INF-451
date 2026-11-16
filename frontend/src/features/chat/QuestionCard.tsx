import { useState } from 'react'

import { Icon, type IconName } from '@/components/icons/Icon'
import { Button } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import type { Purpose } from '@/api/assistantV2'
import type { Question, SendMessage } from '@/api/types'

/** In `onPick` mode a question is answered by tapping an option; its look follows what it asks for. */
const PURPOSE_ICON: Record<Purpose, IconName> = {
  choose_term: 'calendar',
  choose_elective: 'cap',
  choose_alternative: 'calendar',
  pick_section: 'calendar',
  relax: 'tune',
  confirm: 'alert',
  next_step: 'arrow',
  clarify: 'chats',
}

/** next_step and clarify offer a few short choices: they sit side by side. */
const SHORT: ReadonlySet<Purpose> = new Set(['next_step', 'clarify'])

export interface QuestionLabels {
  question: string
  skip: string
  confirm: string
}

/**
 * A question the assistant needs answered. Continue sends the chosen labels and the option ids.
 *
 * With `onPick` (the v2 agent) a single-choice question is answered by one tap on an option, which
 * reports the option id and nothing else; `purpose` picks the layout: a confirmation is a pair of
 * buttons, a next step a row of choices, everything else a list with each option's facts.
 */
export function QuestionCard({
  question,
  onAnswer,
  onPick,
  purpose,
  labels = { question: 'Question', skip: 'Skip', confirm: 'Continue' },
}: {
  question: Pick<Question, 'id' | 'title' | 'options' | 'multi'>
  onAnswer?: (payload: SendMessage) => void
  onPick?: (optionIds: string[]) => void
  purpose?: Purpose
  labels?: QuestionLabels
}) {
  const [picked, setPicked] = useState<string[]>(() =>
    question.options[0] ? [question.options[0].id] : [],
  )
  const [skipped, setSkipped] = useState(false)
  if (skipped) return null

  if (onPick && !question.multi) {
    const kind = purpose ?? 'clarify'
    return (
      <section
        aria-label={labels.question}
        className={cn(
          'anim-rise flex flex-col gap-3 rounded-2xl border bg-surface-2 p-4',
          kind === 'confirm' ? 'border-warning' : 'border-line',
        )}
      >
        <h3 className="flex items-start gap-2 text-[15px] font-semibold">
          <Icon
            name={PURPOSE_ICON[kind]}
            size={16}
            className={cn('mt-1', kind === 'confirm' ? 'text-warning' : 'text-accent')}
          />
          {question.title}
        </h3>
        <div
          role="group"
          aria-label={question.title}
          className={cn(
            kind === 'confirm' || SHORT.has(kind) ? 'flex flex-wrap gap-2' : 'flex flex-col gap-2',
          )}
        >
          {question.options.map((o, i) =>
            kind === 'confirm' ? (
              <Button
                key={o.id}
                variant={i === 0 ? 'primary' : 'secondary'}
                size="lg"
                onClick={() => onPick([o.id])}
              >
                {o.label}
              </Button>
            ) : SHORT.has(kind) ? (
              <button
                key={o.id}
                type="button"
                onClick={() => onPick([o.id])}
                className="press inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line-strong bg-surface px-4 py-2 text-left font-medium hover:border-accent-soft"
              >
                {o.label}
                <Icon name="arrow" size={16} className="text-fg-faint" />
              </button>
            ) : (
              <button
                key={o.id}
                type="button"
                onClick={() => onPick([o.id])}
                className="press flex min-h-[52px] cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-4 py-2 text-left hover:border-accent-soft"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium">{o.label}</span>
                  {o.meta && <span className="text-xs text-fg-muted">{o.meta}</span>}
                </span>
                <Icon name="chevron" size={16} className="text-fg-faint" />
              </button>
            ),
          )}
        </div>
      </section>
    )
  }

  const chosen = question.options.filter((o) => picked.includes(o.id))
  const toggle = (id: string) =>
    setPicked((cur) =>
      question.multi ? (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]) : [id],
    )

  return (
    <section
      aria-label={labels.question}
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
          {labels.skip}
        </Button>
        <Button
          variant="primary"
          disabled={chosen.length === 0}
          onClick={() =>
            onPick
              ? onPick(picked)
              : onAnswer?.({
                  text: chosen.map((o) => o.label).join(', '),
                  answer: { [question.id]: picked },
                })
          }
        >
          {labels.confirm}
        </Button>
      </div>
    </section>
  )
}
