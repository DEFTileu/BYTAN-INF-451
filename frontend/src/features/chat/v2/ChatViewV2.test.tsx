import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MessageV2, QuestionV2 } from '@/api/assistantV2'
import { fixtureView } from '@/features/plan/fixtures'
import { ChatViewV2, type ChatViewV2Props } from './ChatViewV2'
import type { LiveTurnV2 } from './useChatStreamV2'

const VIEW = fixtureView('midway')

const QUESTION: QuestionV2 = {
  id: 'next_step',
  purpose: 'next_step',
  ref: null,
  title: 'С чего начнём?',
  options: [
    { id: 'choose_elective:INF3XX', label: 'Выбрать электив: Technical elective', meta: '' },
    { id: 'show_timetable', label: 'Показать расписание', meta: '' },
  ],
  multi: false,
}

const ASSISTANT: MessageV2 = {
  id: 'm-1',
  role: 'assistant',
  text: 'Осень 2027. В плане 2 курса.',
  term_id: 's5',
  plan_version: 3,
  tools: [{ id: 't1', name: 'edit_plan', status: 'ok', note: '' }],
  cards: [],
  question: QUESTION,
  created_at: '2027-08-20T09:30:00Z',
}

const USER: MessageV2 = {
  ...ASSISTANT,
  id: 'u-1',
  role: 'user',
  text: 'Привет',
  question: null,
  tools: [],
}

const handlers = {
  onSendText: vi.fn(),
  onAction: vi.fn(),
  onStep: vi.fn(),
  onStop: vi.fn(),
  onRetry: vi.fn(),
  onJump: vi.fn(),
}

const view = (props: Partial<ChatViewV2Props> = {}) =>
  render(
    <ChatViewV2
      messages={[]}
      live={null}
      streaming={false}
      changes={null}
      lang="ru"
      view={VIEW}
      {...handlers}
      {...props}
    />,
  )

const live = (patch: Partial<LiveTurnV2> = {}): LiveTurnV2 => ({
  chatId: 'c1',
  payload: { term_id: 's5', text: 'Привет' },
  said: 'Привет',
  status: 'streaming',
  tools: [],
  text: '',
  cards: [],
  question: null,
  changes: [],
  error: null,
  ...patch,
})

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = vi.fn()
  for (const fn of Object.values(handlers)) fn.mockClear()
})

describe('ChatViewV2', () => {
  it('the empty state is the term brief and the plan next steps, not fixed suggestions', async () => {
    view()
    expect(screen.getByRole('heading', { name: 'С чего начнём?' })).toBeInTheDocument()
    expect(screen.getByText(/Осень 2027 · 5-й семестр · Регистрация открыта/)).toBeInTheDocument()
    expect(screen.getByText(/Осталось выбрать электив: Technical elective/)).toBeInTheDocument()

    const steps = within(screen.getByRole('group', { name: /Нажмите шаг/ })).getAllByRole('button')
    expect(steps.map((b) => b.textContent)).toEqual([
      'Выбрать электив: Technical elective',
      'Добавить пересдачу INF271',
      'Показать расписание',
    ])
    await userEvent.click(screen.getByRole('button', { name: 'Добавить пересдачу INF271' }))
    expect(handlers.onStep).toHaveBeenCalledWith(
      'decide_retake:INF271',
      'Добавить пересдачу INF271',
    )
    expect(screen.queryByText('Build my timetable')).not.toBeInTheDocument()
  })

  it('the empty state speaks English and waits while the plan is not here yet', () => {
    view({ lang: 'en', view: null })
    expect(screen.getByRole('heading', { name: 'Where do we start?' })).toBeInTheDocument()
    expect(screen.getByText(/Ask about your courses and timetable/)).toBeInTheDocument()
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
  })

  it('the question of the last answer is a card; a tap sends the action with what the student said', async () => {
    view({ messages: [USER, ASSISTANT] })
    expect(screen.getByRole('button', { name: /Проверено правилами · 1 шаг/ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Показать расписание' }))
    expect(handlers.onAction).toHaveBeenCalledWith(
      { question_id: 'next_step', option_ids: ['show_timetable'] },
      'Показать расписание',
    )
  })

  it('a reply that was only a question, once answered, leaves no empty row', () => {
    const bare: MessageV2 = { ...ASSISTANT, id: 'm-0', text: '', tools: [] }
    const newer: MessageV2 = { ...ASSISTANT, id: 'm-2', tools: [], question: null }
    view({ messages: [bare, newer] })
    expect(screen.getAllByText(/Осень 2027\. В плане 2 курса\./)).toHaveLength(1)
    expect(document.querySelectorAll('.bg-brand')).toHaveLength(1)
  })

  it('an older question is not asked again, and none shows while a turn runs', () => {
    const older: MessageV2 = { ...ASSISTANT, id: 'm-0' }
    const newer: MessageV2 = { ...ASSISTANT, id: 'm-2', question: null }
    view({ messages: [older, newer] })
    expect(screen.queryByRole('region', { name: 'Вопрос' })).not.toBeInTheDocument()
    view({ messages: [ASSISTANT], live: live({ text: 'Минуту' }), streaming: true })
    expect(screen.queryByRole('region', { name: 'Вопрос' })).not.toBeInTheDocument()
  })

  it('the clicked answer shows as the student side, with the answer streaming under it', () => {
    view({
      messages: [ASSISTANT],
      streaming: true,
      live: live({ said: 'INF361', text: 'Добавил INF361.' }),
    })
    expect(screen.getByText('INF361')).toBeInTheDocument()
    expect(screen.getByText('Добавил INF361.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Остановить ответ' })).toBeInTheDocument()
  })

  it('the greeting has no student bubble', () => {
    view({ streaming: true, live: live({ said: null, text: 'Осень 2027.' }) })
    expect(screen.getByText('Осень 2027.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'С чего начнём?' })).not.toBeInTheDocument()
  })

  it('shows the chips of the turn under its answer and a tap points at the pane', async () => {
    view({
      messages: [USER, { ...ASSISTANT, question: null }],
      changes: {
        messageId: 'm-1',
        chips: [
          { key: 'a', label: '+INF361', target: { kind: 'course', code: 'INF361' } },
          { key: 'b', label: 'пт свободна', target: { kind: 'prefs' } },
        ],
      },
    })
    const chips = screen.getByRole('list', { name: 'Что изменилось в плане' })
    expect(
      within(chips)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['+INF361', 'пт свободна'])
    await userEvent.click(
      within(chips).getByRole('button', { name: 'Показать в плане: пт свободна' }),
    )
    expect(handlers.onJump).toHaveBeenCalledWith({ kind: 'prefs' })
  })

  it('source cards sit under the text and link to courses of the plan', async () => {
    view({
      messages: [
        {
          ...ASSISTANT,
          question: null,
          cards: [
            {
              kind: 'locked',
              tool: 'get_course',
              ref: 'INF451',
              data: {
                code: 'INF451',
                title: 'Project Management',
                credits: 6,
                missing: [{ code: 'INF271', title: 'Operating Systems' }],
              },
            },
          ],
        },
      ],
    })
    await userEvent.click(screen.getByRole('button', { name: 'INF271' }))
    expect(handlers.onJump).toHaveBeenCalledWith({ kind: 'course', code: 'INF271' })
  })

  it('a failed turn keeps the message and offers a retry; a version conflict says why', async () => {
    const { unmount } = view({
      live: live({ status: 'error', error: { error: 'assistant_failed', message: 'x' } }),
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Ассистент не ответил. Сообщение сохранено')
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(handlers.onRetry).toHaveBeenCalled()
    unmount()

    view({ live: live({ status: 'error', error: { error: 'version_conflict', message: 'x' } }) })
    expect(screen.getByRole('alert')).toHaveTextContent('План изменился, пока шёл ответ')
  })

  it('typing sends text; until the term is known the box says why it waits', async () => {
    const { unmount } = view({ disabled: 'Загружаю семестр…' })
    expect(screen.getByPlaceholderText('Загружаю семестр…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Отправить' })).toBeDisabled()
    unmount()

    view()
    await userEvent.type(screen.getByRole('textbox'), 'Добавь INF361{Enter}')
    expect(handlers.onSendText).toHaveBeenCalledWith('Добавь INF361')
  })
})
