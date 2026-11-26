import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { QuestionV2 } from '@/api/assistantV2'
import { QuestionCardV2 } from './QuestionCardV2'
import { CHAT } from './strings'

const ELECTIVE: QuestionV2 = {
  id: 'choose_elective:INF3XX',
  purpose: 'choose_elective',
  ref: 'INF3XX',
  title: 'Which elective?',
  multi: false,
  options: [
    { id: 'INF361', label: 'INF361 Machine Learning', meta: '4 cr · 30 seats · fits as is' },
    { id: 'INF372', label: 'INF372 Web Development', meta: '4 cr · 40 seats' },
  ],
}

const show = (question: QuestionV2) => {
  const onPick = vi.fn()
  render(<QuestionCardV2 question={question} t={CHAT.en} onPick={onPick} />)
  return onPick
}

describe('QuestionCardV2', () => {
  it('a list question is answered by a radio and Continue, with the first option chosen', async () => {
    const onPick = show(ELECTIVE)
    expect(screen.getByText('Question')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /INF361/ })).toBeChecked()
    expect(screen.getByText('4 cr · 30 seats · fits as is')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('radio', { name: /INF372/ }))
    expect(onPick).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onPick).toHaveBeenCalledWith(['INF372'])
  })

  it('Skip folds the card away without answering', async () => {
    const onPick = show(ELECTIVE)
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
    expect(onPick).not.toHaveBeenCalled()
  })

  it('a next step is a pill and one tap answers', async () => {
    const onPick = show({
      ...ELECTIVE,
      id: 'next_step',
      purpose: 'next_step',
      options: [{ id: 'show_timetable', label: 'Show the timetable', meta: '' }],
    })
    expect(screen.queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show the timetable' }))
    expect(onPick).toHaveBeenCalledWith(['show_timetable'])
  })

  it('a confirmation is a pair of buttons', async () => {
    const onPick = show({
      ...ELECTIVE,
      purpose: 'confirm',
      options: [
        { id: 'yes', label: 'Yes', meta: '' },
        { id: 'no', label: 'No', meta: '' },
      ],
    })
    await userEvent.click(screen.getByRole('button', { name: 'No' }))
    expect(onPick).toHaveBeenCalledWith(['no'])
  })
})
