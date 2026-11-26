import { useState } from 'react'

import type { QuestionV2 } from '@/api/assistantV2'
import { Icon } from '@/components/icons/Icon'
import { Button } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import { StepButtons } from './StepButtons'
import type { ChatStrings } from './strings'

/**
 * A question the v2 agent needs answered. A confirmation is a pair of buttons, a next step or a short
 * clarification a stack of pills (a tap answers); everything else is a list of options with each one's
 * facts, picked with a radio and sent with Continue.
 */
export function QuestionCardV2({
  question,
  t,
  onPick,
}: {
  question: QuestionV2
  t: ChatStrings
  onPick: (optionIds: string[]) => void
}) {
  const { purpose, options, title, multi } = question
  const [picked, setPicked] = useState<string[]>(() => (options[0] ? [options[0].id] : []))
  const [skipped, setSkipped] = useState(false)
  if (skipped) return null

  if (purpose === 'confirm') {
    return (
      <section
        aria-label={t.question.label}
        className="anim-rise flex flex-col gap-3 rounded-[14px] border border-warning bg-surface p-3.5"
      >
        <h3 className="m-0 flex items-start gap-2 text-sm font-semibold">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-warning" />
          {title}
        </h3>
        <div role="group" aria-label={title} className="flex flex-wrap gap-2">
          {options.map((o, i) => (
            <Button
              key={o.id}
              variant={i === 0 ? 'primary' : 'secondary'}
              size="lg"
              onClick={() => onPick([o.id])}
            >
              {o.label}
            </Button>
          ))}
        </div>
      </section>
    )
  }

  if (purpose === 'next_step' || purpose === 'clarify') {
    return (
      <div className="anim-rise flex flex-col gap-2">
        {purpose === 'clarify' ? (
          <p className="m-0 font-medium">{title}</p>
        ) : (
          <span className="sr-only">{title}</span>
        )}
        <StepButtons steps={options} label={title} onPick={(id) => onPick([id])} />
      </div>
    )
  }

  const toggle = (id: string) =>
    setPicked((cur) =>
      multi ? (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]) : [id],
    )
  return (
    <section
      aria-label={t.question.label}
      className="anim-rise overflow-hidden rounded-[14px] border border-line bg-surface"
    >
      <div className="border-b border-line-2 px-3.5 py-2.5 text-xs text-fg-muted">
        {t.question.label}
      </div>
      <h3 className="m-0 px-3.5 pt-3 pb-1 text-sm font-semibold">{title}</h3>
      <div role={multi ? 'group' : 'radiogroup'} aria-label={title} className="flex flex-col">
        {options.map((o) => {
          const on = picked.includes(o.id)
          return (
            <button
              key={o.id}
              type="button"
              role={multi ? 'checkbox' : 'radio'}
              aria-checked={on}
              onClick={() => toggle(o.id)}
              className="press flex min-h-[52px] cursor-pointer items-center gap-3 border-b border-line-2 px-3.5 py-2.5 text-left last:border-b-0 hover:bg-surface-2"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'h-4 w-4 shrink-0 box-border rounded-full border-[1.5px] transition-[border-width,border-color] duration-150',
                  on ? 'border-[5px] border-accent' : 'border-fg-faint',
                )}
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">{o.label}</span>
                {o.meta && <span className="text-xs text-fg-muted">{o.meta}</span>}
              </span>
            </button>
          )
        })}
      </div>
      <div className="flex justify-end gap-2 border-t border-line-2 px-3.5 py-2.5">
        <Button variant="ghost" size="sm" onClick={() => setSkipped(true)}>
          {t.question.skip}
        </Button>
        <Button
          variant="primary"
          size="sm"
          disabled={picked.length === 0}
          onClick={() => onPick(picked)}
        >
          {t.question.confirm}
        </Button>
      </div>
    </section>
  )
}
