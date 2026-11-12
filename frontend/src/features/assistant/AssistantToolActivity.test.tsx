import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'

import { AssistantToolActivity } from './AssistantToolActivity'

it('shows only reported tools with neutral translated labels and deduplicates by backend name', () => {
  render(
    <AssistantToolActivity
      language="ru"
      tools={['get_student_context', 'check_eligibility', 'check_eligibility', 'future_lookup']}
    />,
  )
  const tools = screen.getByRole('list', { name: 'Использованные инструменты' })
  expect(within(tools).getAllByRole('listitem')).toHaveLength(3)
  expect(within(tools).getByText('Учебные данные')).toBeInTheDocument()
  expect(within(tools).getByText('Проверка пререквизитов')).toBeInTheDocument()
  expect(within(tools).getByText('Инструмент регистрации: future lookup')).toBeInTheDocument()
  expect(within(tools).queryByText('Проверка контекста расписания')).not.toBeInTheDocument()
})

it('omits activity when no backend tools ran', () => {
  render(<AssistantToolActivity language="en" tools={[]} />)
  expect(screen.queryByRole('list', { name: 'Tools used' })).not.toBeInTheDocument()
})

it('supports Kazakh tool names', () => {
  render(<AssistantToolActivity language="kk" tools={['get_study_courses', 'build_timetable']} />)
  const tools = screen.getByRole('list', { name: 'Қолданылған құралдар' })
  expect(within(tools).getByText('Пәндер каталогы')).toBeInTheDocument()
  expect(within(tools).getByText('Кесте құрастыру')).toBeInTheDocument()
})

it.each([
  ['en', 'Clarifying question'],
  ['ru', 'Уточняющий вопрос'],
  ['kk', 'Нақтылау сұрағы'],
] as const)('labels the clarifying question neutrally in %s', (language, label) => {
  render(<AssistantToolActivity language={language} tools={['ask_question']} />)
  expect(screen.getByText(label)).toBeInTheDocument()
})
