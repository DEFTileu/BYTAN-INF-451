import type { AssistantQuestion, AssistantQuestionAnswer } from '@/api/generated'
import {
  QuestionCard,
  type QuestionDraft,
  type QuestionAnswer,
  type QuestionDraftControl,
} from '@/components/ui/QuestionCard'
import { guidedCopy } from '@/features/assistant/guidedCopy'

export function AssistantQuestionCard({
  question,
  language = 'en',
  busy,
  draft,
  onDraftChange,
  onAnswer,
  answer,
  onBack,
}: {
  question: AssistantQuestion
  language?: string
  busy: boolean
  draft?: QuestionDraft
  onDraftChange?: (update: (current: QuestionDraft) => QuestionDraft) => void
  onAnswer: (answer: AssistantQuestionAnswer, summary: string) => void
  answer?: AssistantQuestionAnswer
  onBack?: () => void
}) {
  const copy = guidedCopy(language)
  const control: QuestionDraftControl =
    draft && onDraftChange
      ? {
          draft,
          onDraftChange: (update) =>
            onDraftChange((current) => {
              const next = update(current)
              if (
                question.purpose === 'clarification' ||
                question.stage !== 'preferences' ||
                !next.selected.includes('any')
              )
                return next
              const pickedAny = !current.selected.includes('any')
              return {
                ...next,
                selected: pickedAny ? ['any'] : next.selected.filter((id) => id !== 'any'),
                ...(pickedAny ? { other: '' } : {}),
              }
            }),
        }
      : {}
  const options = (question.options ?? []).map((option) => ({
    id: option.id,
    title: option.title,
    description: option.description ?? undefined,
    disabledReason: option.disabled_reason ?? undefined,
  }))
  function submit(value: QuestionAnswer) {
    const selected = value.selected
    const summary =
      [
        ...options.filter((option) => selected.includes(option.id)).map((option) => option.title),
        ...(value.other ? [value.other] : []),
      ].join('; ') || copy.labels.skipped
    onAnswer(
      { question_id: question.id, selected, ...(value.other ? { other: value.other } : {}) },
      summary,
    )
  }
  return (
    <div aria-busy={busy}>
      <QuestionCard
        question={question.prompt}
        options={options}
        mode={question.mode ?? 'single'}
        allowOther={question.allow_other ?? true}
        submitLabel={
          busy
            ? copy.saving
            : question.stage === 'preferences' && question.purpose !== 'clarification'
              ? copy.build
              : copy.continue
        }
        disabled={busy}
        labels={copy.labels}
        maxOtherLength={2000}
        {...control}
        {...(answer
          ? {
              answer: {
                selected: answer.selected ?? [],
                ...(answer.other ? { other: answer.other } : {}),
              },
            }
          : {})}
        onSubmit={submit}
        onBack={onBack}
        backLabel={copy.back}
        onSkip={question.optional && !answer ? () => submit({ selected: [] }) : undefined}
      />
    </div>
  )
}
