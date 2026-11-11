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
})
