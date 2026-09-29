import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { assert, describe, expect, it, vi } from 'vitest'

import { QuestionCard, type QuestionDraft, type QuestionOption } from '@/components/ui/QuestionCard'

// Named rather than indexed off the array: `noUncheckedIndexedAccess` types `OPTIONS[0]` as
// possibly undefined, and a test should not need a non-null assertion to say "the first one".
const ML: QuestionOption = {
  id: 'ml',
  title: 'Machine Learning',
  description: 'INF431 · Tue 14:00–16:00 · B. Omirzak',
}
const VIZ: QuestionOption = {
  id: 'viz',
  title: 'Data Visualization',
  description: 'INF432 · Fri 10:00–12:00',
}
const MOB: QuestionOption = {
  id: 'mob',
  title: 'Mobile Development',
  description: 'INF433 · Fri 14:00–16:00',
}
const OPTIONS: QuestionOption[] = [ML, VIZ, MOB]

/** Every prop but the draft pair, which is all-or-nothing and has its own test below. */
type CardProps = Partial<Omit<Parameters<typeof QuestionCard>[0], 'draft' | 'onDraftChange'>>

function renderCard(props: CardProps = {}) {
  const onSubmit = vi.fn()
  render(
    <QuestionCard
      question="Choose one course from the Data Science elective group."
      options={OPTIONS}
      mode="single"
      onSubmit={onSubmit}
      {...props}
    />,
  )
  return { onSubmit }
}

describe('QuestionCard', () => {
  it('default: every option is offered with its grounding line, nothing preselected', () => {
    renderCard()

    expect(screen.getByRole('radio', { name: /Machine Learning/ })).not.toBeChecked()
    expect(screen.getByText('INF431 · Tue 14:00–16:00 · B. Omirzak')).toBeInTheDocument()
  })

  it('validation: submit is inert until something is picked, and says so in text', async () => {
    const user = userEvent.setup()
    renderCard()

    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
    // The reason a control is unavailable lives in text, not only in a dimmed pixel.
    expect(screen.getByText('Pick one option to continue.')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: /Data Visualization/ }))

    expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled()
    expect(screen.queryByText('Pick one option to continue.')).not.toBeInTheDocument()
  })

  it('single mode: picking a second option replaces the first', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderCard()

    await user.click(screen.getByRole('radio', { name: /Machine Learning/ }))
    await user.click(screen.getByRole('radio', { name: /Mobile Development/ }))
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    expect(onSubmit).toHaveBeenCalledWith({ selected: ['mob'] })
  })

  it('multi mode: keeps every pick, and submits them in the order the options were given', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderCard({ mode: 'multi' })

    await user.click(screen.getByRole('checkbox', { name: /Mobile Development/ }))
    await user.click(screen.getByRole('checkbox', { name: /Machine Learning/ }))
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    expect(onSubmit).toHaveBeenCalledWith({ selected: ['ml', 'mob'] })
  })

  it('a number key picks the matching option', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderCard()

    // The shortcut is card-scoped: a keyboard user tabs to the question, then presses the digit.
    await user.tab()
    await user.keyboard('2')
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    expect(onSubmit).toHaveBeenCalledWith({ selected: ['viz'] })
  })

  it('free text answers the question on its own, and does not trigger the number shortcut', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderCard()

    await user.type(screen.getByLabelText('Your own answer'), '2 evening sections please')
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    // The leading "2" is text, not a pick of the second option.
    expect(onSubmit).toHaveBeenCalledWith({ selected: [], other: '2 evening sections please' })
  })

  it('single mode: free text takes the slot from a picked option, and clearing it gives it back', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderCard()

    await user.click(screen.getByRole('radio', { name: /Machine Learning/ }))
    await user.type(screen.getByLabelText('Your own answer'), 'evenings only')

    // A radio group with two things selected is the bug this guards.
    expect(screen.getByRole('radio', { name: /Machine Learning/ })).not.toBeChecked()
    expect(screen.getByRole('radio', { name: 'Other' })).toBeChecked()

    await user.clear(screen.getByLabelText('Your own answer'))
    expect(screen.getByRole('radio', { name: 'Other' })).not.toBeChecked()

    await user.click(screen.getByRole('radio', { name: /Mobile Development/ }))
    await user.click(screen.getByRole('button', { name: 'Submit' }))
    expect(onSubmit).toHaveBeenCalledWith({ selected: ['mob'] })
  })

  it('"Other" with an empty field is not an answer', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderCard()

    await user.click(screen.getByRole('radio', { name: 'Other' }))

    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
    expect(screen.getByText('Type your answer, or pick an option.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('the free-text field is not inside its row label, so a click lands in the field', async () => {
    const user = userEvent.setup()
    renderCard()

    const field = screen.getByLabelText('Your own answer')
    await user.click(field)

    // Focusing used to select the row outright, changing a single-choice answer in passing.
    expect(field).toHaveFocus()
    expect(screen.getByRole('radio', { name: 'Other' })).not.toBeChecked()
  })

  it('disabled: the option states why, in text, and cannot be picked', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderCard({
      options: [{ ...ML, disabledReason: 'Answer the required-courses question first.' }, VIZ],
    })

    expect(screen.getByText('Answer the required-courses question first.')).toBeInTheDocument()

    const locked = screen.getByRole('radio', { name: /Machine Learning/ })
    expect(locked).toBeDisabled()

    await user.keyboard('1')
    await user.click(screen.getByRole('radio', { name: /Data Visualization/ }))
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    expect(onSubmit).toHaveBeenCalledWith({ selected: ['viz'] })
  })

  it('answered: collapses to the chosen answer and stops accepting input', () => {
    renderCard({ answer: { selected: ['viz'] } })

    expect(screen.getByText('Data Visualization')).toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument()
  })

  it('answered with nothing: says it was skipped rather than showing an empty row', () => {
    renderCard({ answer: { selected: [] } })

    expect(screen.getByText('Skipped.')).toBeInTheDocument()
  })

  it('answered: offers no dead controls — no collapse chevron once the options are gone', () => {
    renderCard({ answer: { selected: ['viz'] } })

    expect(screen.queryByRole('button', { name: 'Collapse question' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Expand question' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Dismiss question' })).not.toBeInTheDocument()
  })

  it('answered: "Change" is offered only where the caller can act on it', async () => {
    const user = userEvent.setup()
    const onReopen = vi.fn()

    const { rerender } = render(
      <QuestionCard
        question="Choose one course from the Data Science elective group."
        options={OPTIONS}
        mode="single"
        onSubmit={vi.fn()}
        answer={{ selected: ['viz'] }}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Change' })).not.toBeInTheDocument()

    rerender(
      <QuestionCard
        question="Choose one course from the Data Science elective group."
        options={OPTIONS}
        mode="single"
        onSubmit={vi.fn()}
        answer={{ selected: ['viz'] }}
        onReopen={onReopen}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Change' }))
    expect(onReopen).toHaveBeenCalledOnce()
  })

  it('reopening pre-ticks the previous answer instead of starting empty', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderCard({ mode: 'multi', initialSelected: ['ml', 'viz'] })

    expect(screen.getByRole('checkbox', { name: /Machine Learning/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Data Visualization/ })).toBeChecked()

    await user.click(screen.getByRole('checkbox', { name: /Data Visualization/ }))
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    expect(onSubmit).toHaveBeenCalledWith({ selected: ['ml'] })
  })

  it('hands out its root, so a caller can bring the question back and give it focus', async () => {
    const user = userEvent.setup()
    const ref = createRef<HTMLDivElement>()
    const { onSubmit } = renderCard({ ref })

    // A thread that keeps the open question among its messages scrolls to this element and focuses
    // it. Without the ref there is nothing to scroll to; without the focus the keyboard stays where
    // it was, and the card's own 1-9 shortcuts stay out of reach.
    assert(ref.current, 'the card should expose its root element')
    ref.current.focus()
    expect(ref.current).toHaveFocus()

    await user.keyboard('2')
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    expect(onSubmit).toHaveBeenCalledWith({ selected: ['viz'] })
  })

  it('lets a caller hold the answer in progress, instead of keeping it in the card', async () => {
    const user = userEvent.setup()
    const onDraftChange = vi.fn<(update: (current: QuestionDraft) => QuestionDraft) => void>()
    const onSubmit = vi.fn()
    const card = (draft: QuestionDraft) => (
      <QuestionCard
        question="Which sections do you want?"
        options={OPTIONS}
        mode="multi"
        draft={draft}
        onDraftChange={onDraftChange}
        onSubmit={onSubmit}
      />
    )
    const { rerender } = render(card({ selected: [], other: '' }))

    await user.click(screen.getByRole('checkbox', { name: /Machine Learning/ }))

    // What comes back is an updater, not a finished value — applied to whatever the caller holds
    // at the time, so two changes inside one render compose instead of the second losing the first.
    const update = onDraftChange.mock.calls[0]?.[0]
    assert(update, 'the change should be reported to the caller')
    expect(update({ selected: [], other: '' })).toEqual({ selected: ['ml'], other: '' })
    expect(update({ selected: ['viz'], other: 'evenings' })).toEqual({
      selected: ['viz', 'ml'],
      other: 'evenings',
    })

    // And nothing is kept behind the caller's back: the row stays unticked until the caller hands
    // the new draft back.
    expect(screen.getByRole('checkbox', { name: /Machine Learning/ })).not.toBeChecked()

    // Which is what lets a remount — the thread moving the card to another placement — carry on
    // from where the student was.
    rerender(card({ selected: ['ml', 'viz'], other: 'evening sections' }))

    expect(screen.getByRole('checkbox', { name: /Machine Learning/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Data Visualization/ })).toBeChecked()
    expect(screen.getByLabelText('Your own answer')).toHaveValue('evening sections')

    await user.click(screen.getByRole('button', { name: 'Submit' }))
    expect(onSubmit).toHaveBeenCalledWith({ selected: ['ml', 'viz'], other: 'evening sections' })
  })

  it('collapsing hides the options without answering the question', async () => {
    const user = userEvent.setup()
    renderCard()

    await user.click(screen.getByRole('button', { name: 'Collapse question' }))

    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Expand question' })).toBeInTheDocument()
  })
})
