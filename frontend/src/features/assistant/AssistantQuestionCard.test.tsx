import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { AssistantQuestion } from '@/api/generated'
import { AssistantQuestionCard } from '@/features/assistant/AssistantQuestionCard'

const question: AssistantQuestion = {
  id: 'a'.repeat(32),
  stage: 'preferences',
  purpose: 'clarification',
  prompt: 'Пятница обязательно должна быть свободной?',
  options: [
    { id: 'required', title: 'Обязательно' },
    { id: 'preferred', title: 'Желательно' },
  ],
  mode: 'single',
  allow_other: false,
}

describe('AssistantQuestionCard', () => {
  it('continues a native clarification with its server IDs rather than promising a build', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    render(
      <AssistantQuestionCard question={question} language="ru" busy={false} onAnswer={onAnswer} />,
    )
    expect(screen.queryByRole('button', { name: 'Собрать расписание' })).not.toBeInTheDocument()
    const submit = screen.getByRole('button', { name: 'Продолжить' })
    expect(submit).toBeDisabled()
    await user.click(screen.getByRole('radio', { name: 'Обязательно' }))
    await user.click(submit)
    expect(onAnswer).toHaveBeenCalledWith(
      { question_id: question.id, selected: ['required'] },
      'Обязательно',
    )
  })

  it('keeps the legacy guided Build label when purpose is absent', () => {
    const legacy = { ...question }
    delete legacy.purpose
    render(<AssistantQuestionCard question={legacy} busy={false} onAnswer={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Build schedule' })).toBeInTheDocument()
  })

  it('preserves a disabled native answer while the accepted turn is being saved', () => {
    render(<AssistantQuestionCard question={question} busy onAnswer={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Saving your answer…' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Обязательно' })).toBeDisabled()
  })
})
