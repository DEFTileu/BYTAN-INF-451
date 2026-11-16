import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { ToolTraceV2 } from '@/api/assistantV2'
import { CHAT } from './strings'
import { ToolSummary } from './ToolSummary'

const tools: ToolTraceV2[] = [
  { id: '1', name: 'find_courses', status: 'ok', note: '' },
  { id: '2', name: 'edit_plan', status: 'ok', note: '' },
  {
    id: '3',
    name: 'get_sections',
    status: 'insufficient_data',
    note: 'No sections are published.',
  },
]

describe('ToolSummary', () => {
  it('is one folded line that counts the steps, with no rule names', () => {
    render(<ToolSummary tools={tools} t={CHAT.ru} />)
    const line = screen.getByRole('button', { name: 'Проверено правилами · 3 шага' })
    expect(line).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('edit_plan')).not.toBeInTheDocument()
    expect(screen.queryByText('Изменил план')).not.toBeInTheDocument()
  })

  it('opens to the human words of each step, with the rule name beside them', async () => {
    render(<ToolSummary tools={tools} t={CHAT.ru} />)
    await userEvent.click(screen.getByRole('button', { name: /Проверено правилами/ }))

    const steps = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(steps).toHaveLength(3)
    const [found, edited, sections] = steps.map((step) => within(step))
    expect(found?.getByText('Нашёл курсы')).toBeInTheDocument()
    expect(found?.getByText('find_courses')).toBeInTheDocument()
    expect(edited?.getByText('Изменил план')).toBeInTheDocument()
    // A step that found nothing says so, with the server's note.
    expect(sections?.getByText('Посмотрел секции')).toBeInTheDocument()
    expect(sections?.getByText('No sections are published.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Проверено правилами/ }))
    expect(screen.queryByText('edit_plan')).not.toBeInTheDocument()
  })

  it('speaks English and counts one step in the singular', () => {
    render(<ToolSummary tools={tools.slice(0, 1)} t={CHAT.en} />)
    expect(screen.getByRole('button', { name: 'Checked by rules · 1 step' })).toBeInTheDocument()
  })

  it('while a step runs it says the rules are working, and the step reads in the present tense', async () => {
    render(
      <ToolSummary
        tools={[{ id: '1', name: 'finalize_plan', status: 'running', note: '' }]}
        t={CHAT.en}
      />,
    )
    const line = screen.getByRole('button', { name: 'Checking by rules · 1 step' })
    await userEvent.click(line)
    expect(screen.getByText('Building the checklist')).toBeInTheDocument()
  })

  it('shows a rule this build has no words for under its own name', async () => {
    render(
      <ToolSummary
        tools={[{ id: '1', name: 'brand_new_rule', status: 'ok', note: '' }]}
        t={CHAT.ru}
      />,
    )
    await userEvent.click(screen.getByRole('button'))
    expect(screen.getByText('brand_new_rule')).toBeInTheDocument()
  })

  it('shows nothing without steps', () => {
    const { container } = render(<ToolSummary tools={[]} t={CHAT.ru} />)
    expect(container).toBeEmptyDOMElement()
  })
})
