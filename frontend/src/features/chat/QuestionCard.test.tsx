import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { Question } from '@/api/types'
import { QuestionCard } from './QuestionCard'

const question: Question = {
  id: 'track',
  title: 'Which track?',
  options: [
    { id: 'a', label: 'Plan A', meta: '' },
    { id: 'b', label: 'Plan B', meta: '' },
  ],
  multi: false,
}

describe('QuestionCard', () => {
  it('answers with the chosen label and the option id keyed by the question id', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    render(<QuestionCard question={question} onAnswer={onAnswer} />)

    await user.click(screen.getByRole('radio', { name: 'Plan B' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(onAnswer).toHaveBeenCalledWith({ text: 'Plan B', answer: { track: ['b'] } })
  })

  describe('by tap (v2)', () => {
    const labels = { question: 'Вопрос', skip: 'Пропустить', confirm: 'Продолжить' }
    const options = [
      { id: 'yes', label: 'Убрать', meta: '' },
      { id: 'no', label: 'Оставить', meta: '' },
    ]

    it('one tap answers with the option id alone, in a list for a choice', async () => {
      const user = userEvent.setup()
      const onPick = vi.fn()
      render(
        <QuestionCard
          question={{ ...question, id: 'choose_elective:INF3XX' }}
          purpose="choose_elective"
          onPick={onPick}
          labels={labels}
        />,
      )
      expect(screen.getByRole('region', { name: 'Вопрос' })).toBeInTheDocument()
      // No Continue and no radio: the tap is the answer.
      expect(screen.queryByRole('button', { name: 'Продолжить' })).not.toBeInTheDocument()
      expect(screen.queryByRole('radio')).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Plan B' }))
      expect(onPick).toHaveBeenCalledWith(['b'])
    })

    it('a confirmation is a pair of buttons with the affirmative one first and a warning border', async () => {
      const user = userEvent.setup()
      const onPick = vi.fn()
      render(
        <QuestionCard
          question={{ id: 'confirm:remove:INF351', title: 'Убрать INF351?', options, multi: false }}
          purpose="confirm"
          onPick={onPick}
          labels={labels}
        />,
      )
      expect(screen.getByRole('region', { name: 'Вопрос' })).toHaveClass('border-warning')
      const buttons = screen.getAllByRole('button')
      expect(buttons.map((b) => b.textContent)).toEqual(['Убрать', 'Оставить'])
      await user.click(screen.getByRole('button', { name: 'Оставить' }))
      expect(onPick).toHaveBeenCalledWith(['no'])
    })

    it('next steps sit side by side as short choices', async () => {
      const user = userEvent.setup()
      const onPick = vi.fn()
      render(
        <QuestionCard
          question={{ id: 'next_step', title: 'С чего начнём?', options, multi: false }}
          purpose="next_step"
          onPick={onPick}
          labels={labels}
        />,
      )
      expect(screen.getByRole('group', { name: 'С чего начнём?' })).toHaveClass('flex-wrap')
      await user.click(screen.getByRole('button', { name: 'Убрать' }))
      expect(onPick).toHaveBeenCalledWith(['yes'])
    })

    it('a multiple-choice question still asks to continue', async () => {
      const user = userEvent.setup()
      const onPick = vi.fn()
      render(
        <QuestionCard
          question={{ ...question, multi: true }}
          purpose="clarify"
          onPick={onPick}
          labels={labels}
        />,
      )
      await user.click(screen.getByRole('checkbox', { name: 'Plan B' }))
      await user.click(screen.getByRole('button', { name: 'Продолжить' }))
      expect(onPick).toHaveBeenCalledWith(['a', 'b'])
    })
  })
})
