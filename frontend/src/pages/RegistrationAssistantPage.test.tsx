import { downloadScheduleImage } from '@/features/schedule/downloadScheduleImage'

vi.mock('@/features/schedule/downloadScheduleImage', () => ({
  downloadScheduleImage: vi.fn().mockResolvedValue(undefined),
}))

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AssistantChatResponse, AssistantTurnRequest } from '@/api/generated'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { RegistrationAssistantPage } from '@/pages/RegistrationAssistantPage'
import { ProtectedRoute } from '@/routes/ProtectedRoute'

const {
  getCurrentAccount,
  getStudentProfile,
  logout,
  chatWithAssistant,
  listAssistantDrafts,
  createAssistantDraft,
  getAssistantDraft,
  updateAssistantDraft,
  checkAssistantDraft,
  buildAssistantDraft,
  listAssistantConversations,
  getAssistantConversation,
  createAssistantConversation,
  updateAssistantConversation,
  deleteAssistantConversation,
} = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  getStudentProfile: vi.fn(),
  logout: vi.fn(),
  chatWithAssistant: vi.fn(),
  listAssistantDrafts: vi.fn(),
  createAssistantDraft: vi.fn(),
  getAssistantDraft: vi.fn(),
  updateAssistantDraft: vi.fn(),
  checkAssistantDraft: vi.fn(),
  buildAssistantDraft: vi.fn(),
  listAssistantConversations: vi.fn(),
  getAssistantConversation: vi.fn(),
  createAssistantConversation: vi.fn(),
  updateAssistantConversation: vi.fn(),
  deleteAssistantConversation: vi.fn(),
}))

let savedConversations = new Map<
  string,
  {
    id: string
    draft_id: string
    title: string
    revision: number
    data_source: string
    updated_at: string
    turns: Array<{
      id: string
      sequence: number
      message: string
      action?: AssistantTurnRequest['action']
      tool?: AssistantTurnRequest['tool']
      answer?: AssistantTurnRequest['answer']
      status: string
      request_id: string
      result?: unknown
      draft_revision: number
      created_at: string
    }>
  }
>()
let deletedConversations = new Set<string>()
let archivedConversations = new Map<
  string,
  NonNullable<ReturnType<typeof savedConversations.get>>
>()
let replacementChatSequence = 0

vi.mock('@/api/generated', () => ({
  listAssistantConversations,
  getAssistantConversation,
  createAssistantConversation,
  updateAssistantConversation,
  deleteAssistantConversation,

  listAssistantDrafts,
  createAssistantDraft,
  getAssistantDraft,
  updateAssistantDraft,
  checkAssistantDraft,
  buildAssistantDraft,
  getCurrentAccount,
  getStudentProfile,
  logout,
  chatWithAssistant,
  streamAssistantTurn: async (options: {
    path: { conversation_id: string }
    body: AssistantTurnRequest
  }) => ({
    stream: (async function* () {
      const chat = savedConversations.get(options.path.conversation_id)
      if (!chat) throw new Error('Chat not found')
      const draftResult = await getAssistantDraft.mock.results.at(-1)?.value
      const existingTurn = chat.turns.find((item) => item.request_id === options.body.request_id)
      const turn = existingTurn ?? {
        id: options.body.request_id,
        sequence: chat.revision + 1,
        message: options.body.message ?? '',
        action: options.body.action,
        tool: options.body.tool,
        answer: options.body.answer,
        request_id: options.body.request_id,
        status: 'pending',
        draft_revision: draftResult.data.revision,
        created_at: '2026-10-07T00:00:00Z',
      }
      turn.status = 'pending'
      if (!existingTurn) {
        chat.turns.push(turn)
        chat.revision += 1
      }
      yield { event: 'status', message: 'Checking your registration data.' }
      try {
        const { data } =
          options.body.action === 'start'
            ? {
                data: {
                  intent: 'unsupported',
                  status: 'ok',
                  reply: 'Здравствуйте! Что хотите сделать?',
                  is_greeting: true,
                  tools_called: [],
                  flow: {
                    stage: 'goal',
                    language: 'ru',
                    selected_course_codes: [],
                    draft_course_codes: [],
                  },
                  question: {
                    id: 'initial-goal',
                    stage: 'goal',
                    prompt: 'Что хотите сделать?',
                    mode: 'single',
                    allow_other: true,
                    options: [{ id: 'build_timetable', title: 'Собрать расписание' }],
                  },
                },
              }
            : await chatWithAssistant({ body: options.body })
        Object.assign(turn, { status: 'completed', result: data })
        yield { event: 'result', result: data }
      } catch (error) {
        turn.status = 'failed'
        throw error
      }
    })(),
  }),
  streamAssistantChat: async (options: { body: { message: string } }) => ({
    stream: (async function* () {
      yield { event: 'status', message: 'Checking your registration data.' }
      const { data } = await chatWithAssistant({ body: options.body })
      yield { event: 'result', result: data }
    })(),
  }),
}))

/**
 * The sidebar's account menu reads the session and its `Profile` item is a `<Link>`, so the page
 * needs a query client, the auth provider and a router in scope. In the app all three are above it,
 * and it mounts behind `ProtectedRoute` — which is also what opens the profile dialog over it.
 */
async function renderPage(
  profileSource: 'bytan' | 'sdu_platform' = 'bytan',
  fullName?: string,
  initialEntry = '/',
) {
  getCurrentAccount.mockResolvedValue({
    data: {
      id: '1',
      email: 'student@sdu.edu.kz',
      created_at: '2026-01-01T00:00:00Z',
      profile_source: profileSource,
      first_name: fullName,
    },
    response: { ok: true, status: 200 },
  })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const view = render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={[initialEntry]}>
            <Routes>
              <Route element={<ProtectedRoute />}>
                <Route path="/" element={<RegistrationAssistantPage />} />
                <Route path="/courses" element={<h1>Course catalog</h1>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  )
  // `ProtectedRoute` renders the page only once the session check resolves.
  await screen.findByRole('button', { name: /Твой аккаунт/ })
  if (
    profileSource === 'sdu_platform' ||
    import.meta.env.VITE_ENABLE_MOCK_QUESTION_TOOL !== 'true'
  ) {
    if (initialEntry === '/') {
      await waitFor(() => expect(savedConversations.size).toBeGreaterThan(0))
      await waitFor(() =>
        expect(
          [...savedConversations.values()].some((chat) =>
            chat.turns.some((turn) => turn.status === 'completed'),
          ),
        ).toBe(true),
      )
    }
  }
  return { ...view, queryClient }
}

beforeEach(() => {
  vi.mocked(downloadScheduleImage).mockResolvedValue(undefined)
  sessionStorage.clear()
  // Preserve the prototype interaction tests while production hides this scripted tool.
  vi.stubEnv('VITE_ENABLE_MOCK_QUESTION_TOOL', 'true')
  listAssistantDrafts.mockResolvedValue({
    data: { items: [] },
    response: { ok: true, status: 200 },
  })
  savedConversations = new Map()
  deletedConversations = new Set()
  archivedConversations = new Map()
  replacementChatSequence = 0
  const ok = (data: unknown) => ({ data, response: { ok: true, status: 200 } })
  listAssistantConversations.mockReset()
  listAssistantConversations.mockImplementation(async () => {
    await Promise.resolve()
    const result = listAssistantDrafts.mock.results.at(-1)?.value
    const drafts = result ? (await result).data.items : []
    for (const draft of drafts) {
      const id = `chat-${draft.id}`
      if (!savedConversations.has(id) && !deletedConversations.has(id))
        savedConversations.set(id, { ...draft, id, draft_id: draft.id, revision: 1, turns: [] })
    }
    return ok({
      items: Array.from(savedConversations.values()).map((chat) => ({ ...chat, turns: undefined })),
    })
  })
  getAssistantConversation.mockReset()
  getAssistantConversation.mockImplementation(
    async ({ path }: { path: { conversation_id: string } }) =>
      ok(structuredClone(savedConversations.get(path.conversation_id))),
  )
  createAssistantConversation.mockReset()
  createAssistantConversation.mockImplementation(
    async ({ body }: { body: { draft_id: string } }) => {
      const { data: draft } = await getAssistantDraft({ path: { draft_id: body.draft_id } })
      const defaultId = `chat-${draft.id}`
      const item = {
        id: deletedConversations.has(defaultId)
          ? `${defaultId}-new-${++replacementChatSequence}`
          : defaultId,
        draft_id: draft.id,
        title: draft.title,
        revision: 1,
        data_source: draft.data_source,
        updated_at: draft.updated_at,
        turns: [],
      }
      savedConversations.set(item.id, item)
      return ok(item)
    },
  )
  deleteAssistantConversation.mockReset()
  updateAssistantConversation.mockReset()
  updateAssistantConversation.mockImplementation(
    async ({
      path,
      body,
    }: {
      path: { conversation_id: string }
      body: { title: string; revision: number }
    }) => {
      const chat = savedConversations.get(path.conversation_id)
      if (!chat || chat.revision !== body.revision)
        return {
          error: { error: { code: 'conversation_revision_conflict', message: 'Chat changed' } },
          response: { ok: false, status: 409 },
        }
      chat.title = body.title
      chat.revision += 1
      return ok({ ...chat, turns: undefined })
    },
  )
  deleteAssistantConversation.mockImplementation(
    async ({ path }: { path: { conversation_id: string } }) => {
      const archived = savedConversations.get(path.conversation_id)
      if (archived) archivedConversations.set(path.conversation_id, structuredClone(archived))
      savedConversations.delete(path.conversation_id)
      deletedConversations.add(path.conversation_id)
      return { response: { ok: true, status: 204 } }
    },
  )
  createAssistantDraft.mockReset()
  getAssistantDraft.mockReset()
  const emptyDraft = {
    id: 'empty-draft',
    title: 'Semester plan',
    revision: 1,
    updated_at: '2026-10-07T00:00:00Z',
    data_source: 'fixture',
    course_codes: [],
    section_ids: [],
    preferences: {},
    note: '',
    sections: [],
    validation: {
      conflicts: [],
      missing_kinds: [],
      duplicate_kinds: [],
      missing_schedule_section_ids: [],
      full_section_ids: [],
      unknown_capacity_section_ids: [],
      required_free_day_section_ids: [],
      unavailable_courses: [],
      eligibility: [],
      valid: true,
      complete: false,
    },
  }
  createAssistantDraft.mockResolvedValue(ok(emptyDraft))
  getAssistantDraft.mockResolvedValue(ok(emptyDraft))
  updateAssistantDraft.mockReset()
  checkAssistantDraft.mockReset()
  buildAssistantDraft.mockReset()
  getCurrentAccount.mockReset()
  chatWithAssistant.mockReset()
  logout.mockReset()
  getCurrentAccount.mockResolvedValue({
    data: { id: '1', email: 'student@sdu.edu.kz', created_at: '2026-01-01T00:00:00Z' },
    response: { ok: true, status: 200 },
  })
  getStudentProfile.mockResolvedValue({
    data: {
      program: 'Information Systems',
      year: 3,
      credit_limit: 30,
      earned_credits: 0,
      passed_count: 0,
      failed_count: 0,
      completed: [],
      unknown_codes: [],
    },
    response: { ok: true, status: 200 },
  })
})

const REQUIRED_COURSES = ['Database Systems', 'Software Engineering', 'Project Management']

async function answerRequired(user: ReturnType<typeof userEvent.setup>) {
  for (const course of REQUIRED_COURSES) {
    await user.click(screen.getByRole('checkbox', { name: new RegExp(course) }))
  }
  await user.click(screen.getByRole('button', { name: 'Submit' }))
}

async function answerElective(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('radio', { name: /Machine Learning/ }))
  await user.click(screen.getByRole('button', { name: 'Submit' }))
}

/** The block the composer sits in — a docked question card is rendered inside it, above the form. */
function composerDock() {
  const form = screen.getByPlaceholderText(/BYTAN/).closest('form')
  assert(form, 'the composer should be a <form>')
  const dock = form.parentElement
  assert(dock, 'the composer form should sit in a block of its own')
  return dock
}

/** The assistant turn that introduces the required-courses question. */
function requiredTurn() {
  const message = screen.getByText(/I found/, { selector: 'p' })
  const turn = message.parentElement
  assert(turn, 'the opening message should sit in an assistant turn')
  return turn
}

/** The conversation's scroll viewport — the box the composer dock takes its height out of. */
function conversationThread() {
  const thread = requiredTurn().closest('.chat-thread')
  assert(thread instanceof HTMLElement, 'the conversation should scroll in a thread of its own')
  return thread
}

/**
 * A `matchMedia` that answers for a given viewport width, and can be moved to another one
 * mid-session — a tablet rotating, or a window snapped to half the screen.
 *
 * Every `min-width` query is answered from the same width, so a test names a width rather than a
 * breakpoint. The listeners are real, because `useMediaQuery` subscribes to them and a no-op pair
 * would make every width look static — which is how a question's unsubmitted ticks were lost on
 * rotation without a single test noticing.
 */
let viewportWidth = 360
const viewportListeners = new Set<() => void>()

function minWidthOf(query: string) {
  const match = /min-width:\s*(\d+)px/.exec(query)
  return match?.[1] === undefined ? null : Number(match[1])
}

function stubViewport(initial: number) {
  viewportWidth = initial
  viewportListeners.clear()
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
    const min = minWidthOf(query)
    return {
      get matches() {
        return min !== null && viewportWidth >= min
      },
      media: query,
      onchange: null,
      addEventListener: (_: string, listener: () => void) => {
        if (min !== null) viewportListeners.add(listener)
      },
      removeEventListener: (_: string, listener: () => void) => {
        viewportListeners.delete(listener)
      },
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    } as unknown as MediaQueryList
  })
}

/** A viewport that answers yes to the reduced-motion preference and no to every width. */
function stubReducedMotion() {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  )
}

/** Resize the viewport, the way rotating a tablet does. */
function resizeTo(width: number) {
  act(() => {
    viewportWidth = width
    for (const listener of viewportListeners) listener()
  })
}

/** The assistant turn that introduces the elective question. */
function electiveTurn() {
  // The count sits in a `<strong>`, and Testing Library matches a node's own text nodes only —
  // so the message reads "Choose … from the …" here. Anchored, because the question card's own
  // "Choose one course from the Data Science elective group." is a `<p>` at this width too.
  const message = screen.getByText(/^Choose from the Data Science/, { selector: 'p' })
  const turn = message.parentElement
  assert(turn, 'the elective message should sit in an assistant turn')
  return turn
}

describe('RegistrationAssistantPage', () => {
  it('shows the account name and email in the sidebar', async () => {
    await renderPage('sdu_platform', 'Synthetic Student')
    const account = screen.getByRole('button', { name: /Твой аккаунт, Synthetic Student/ })
    expect(account).toHaveTextContent('Synthetic Student')
    expect(account).toHaveTextContent('student@sdu.edu.kz')
  })
  it('opens the course catalog from the bottom of the chat sidebar', async () => {
    const user = userEvent.setup()
    await renderPage()
    const sidebar = screen.getByLabelText('История чатов и профиль')
    const courses = within(sidebar).getByRole('link', { name: 'Курсы' })

    expect(courses).toHaveAttribute('href', '/courses')
    expect(courses.parentElement).toContainElement(
      within(sidebar).getByRole('button', { name: /Твой аккаунт/ }),
    )
    await user.click(courses)
    expect(screen.getByRole('heading', { name: 'Course catalog' })).toBeInTheDocument()
  })

  it('shows the original chat and sidebar without the scripted question tool by default', async () => {
    vi.stubEnv('VITE_ENABLE_MOCK_QUESTION_TOOL', 'false')
    await renderPage()

    expect(screen.getByLabelText('История чатов и профиль')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Ассистент регистрации' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Спроси BYTAN…')).toBeInTheDocument()
    expect(screen.getByText('Здравствуйте! Что хотите сделать?')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Database Systems/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument()

    chatWithAssistant.mockResolvedValue({
      data: { intent: 'unsupported', status: 'insufficient_data', reply: 'Name a course code.' },
    })
    const user = userEvent.setup()
    await user.type(screen.getByPlaceholderText('Спроси BYTAN…'), 'What electives are left?')
    await user.click(screen.getByRole('button', { name: 'Отправить сообщение' }))
    await screen.findByText('What electives are left?')
  })

  it('shows reported seats, fetch time and unknown capacity from the streamed result', async () => {
    const user = userEvent.setup()
    const timestamp = '2026-10-07T04:00:00Z'
    chatWithAssistant.mockResolvedValue({
      data: {
        intent: 'list_sections',
        status: 'ok',
        reply: 'Seats are a cached source snapshot.',
        course_codes: ['INF302'],
        sections: ['INF302-01N', 'INF302-02N'],
        section_details: [
          {
            id: 'INF302-01N',
            course_code: 'INF302',
            kind: 'N',
            number: '01',
            instructor: 'Test Instructor',
            slots: [],
            capacity: 30,
            enrolled: 10,
            free_seats: 20,
          },
          {
            id: 'INF302-02N',
            course_code: 'INF302',
            kind: 'N',
            number: '02',
            slots: [],
            capacity: 0,
            enrolled: 0,
            free_seats: 0,
          },
        ],
        sections_fetched_at: { INF302: timestamp },
      },
    })
    await renderPage('sdu_platform')
    await user.type(screen.getByPlaceholderText('Спроси BYTAN…'), 'Show quotas INF302')
    await user.click(screen.getByRole('button', { name: 'Отправить сообщение' }))
    const sections = await screen.findByRole('region', { name: 'Секции INF302' })
    expect(within(sections).getByText('Преподаватель: Test Instructor')).toBeInTheDocument()
    expect(within(sections).getByText('20 из 30 свободно по последним данным')).toBeInTheDocument()
    expect(within(sections).getByText(/Получено/)).toHaveTextContent(
      new Date(timestamp).toLocaleString(),
    )
    expect(within(sections).getByText('Данных о местах нет')).toBeInTheDocument()
    expect(screen.queryByText(/^Sections:/)).not.toBeInTheDocument()
  })

  it('sends SDU messages to the assistant and renders only the returned structured facts', async () => {
    const user = userEvent.setup()
    chatWithAssistant.mockResolvedValue({
      data: {
        intent: 'check_eligibility',
        status: 'ok',
        reply: 'Eligibility was checked against your registration data.',
        course_codes: ['INF302'],
        sections: ['INF302-01'],
        reasons: ['Prerequisite INF201 is completed.'],
        eligible: true,
      },
      response: { ok: true, status: 200 },
    })
    await renderPage('sdu_platform')

    const input = screen.getByPlaceholderText('Спроси BYTAN…')
    await user.type(input, '  Can I take INF302?  ')
    await user.click(screen.getByRole('button', { name: 'Отправить сообщение' }))

    expect(chatWithAssistant).toHaveBeenCalledWith({
      body: expect.objectContaining({
        message: 'Can I take INF302?',
        request_id: expect.any(String),
        revision: expect.any(Number),
      }),
    })
    expect(
      await screen.findByText('Eligibility was checked against your registration data.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Допуск: есть')).toBeInTheDocument()
    expect(screen.getByText('Курсы: INF302')).toBeInTheDocument()
    expect(screen.getByText('INF302-01')).toBeInTheDocument()
    expect(screen.getByText(/Для этих секций не пришли преподаватель/)).toBeInTheDocument()
    expect(screen.getByText('Prerequisite INF201 is completed.')).toBeInTheDocument()
    expect(input).toHaveValue('')
  })

  it('keeps the live message on error and retries it without a duplicate pending submit', async () => {
    const user = userEvent.setup()
    let resolveChat: ((value: unknown) => void) | undefined
    chatWithAssistant
      .mockRejectedValueOnce(new Error('Network unavailable'))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveChat = resolve
          }),
      )
    await renderPage('sdu_platform')

    const input = screen.getByPlaceholderText('Спроси BYTAN…')
    await user.type(input, 'Show my sections')
    await user.click(screen.getByRole('button', { name: 'Отправить сообщение' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Network unavailable')
    expect(input).toHaveValue('Show my sections')

    await user.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(chatWithAssistant).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: 'Отправить сообщение' })).toBeDisabled()
    expect(input).toBeDisabled()
    const form = input.closest('form')
    assert(form, 'the composer should be a form')
    fireEvent.submit(form)
    expect(chatWithAssistant).toHaveBeenCalledTimes(2)
    resolveChat?.({
      data: {
        intent: 'list_sections',
        status: 'insufficient_data',
        reply: 'Sections are unavailable.',
      },
      response: { ok: true, status: 200 },
    })
    expect(await screen.findByText('Sections are unavailable.')).toBeInTheDocument()
    expect(input).toHaveValue('')
  })

  it('prevents switching chats while a live response is pending', async () => {
    const user = userEvent.setup()
    let resolveChat: ((value: unknown) => void) | undefined
    chatWithAssistant.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveChat = resolve
        }),
    )
    await renderPage('sdu_platform')

    await user.type(screen.getByPlaceholderText('Спроси BYTAN…'), 'List my courses')
    await user.click(screen.getByRole('button', { name: 'Отправить сообщение' }))
    expect(await screen.findByText(/Переключить чат можно будет/)).toBeInTheDocument()

    const sidebar = screen.getByLabelText('История чатов и профиль')
    for (const button of within(sidebar).getAllByRole('button', { name: 'Новый чат' })) {
      expect(button).toBeDisabled()
      expect(button).toHaveAttribute('aria-describedby', 'chat-switching-note')
    }
    const chatRow = within(sidebar).getByRole('button', { name: 'Новый чат' })
    expect(chatRow).toBeDisabled()

    resolveChat?.({
      data: { intent: 'list_courses', status: 'ok', reply: 'Here are your available courses.' },
      response: { ok: true, status: 200 },
    })
    expect(await screen.findByText('Here are your available courses.')).toBeInTheDocument()
    await waitFor(() => expect(chatRow).not.toBeDisabled())
  })

  it('shows the submitted message and progress immediately, then the result before history refresh finishes', async () => {
    const user = userEvent.setup()
    let resolveChat: ((value: unknown) => void) | undefined
    chatWithAssistant.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveChat = resolve
        }),
    )
    await renderPage('sdu_platform')
    await user.type(screen.getByPlaceholderText('Спроси BYTAN…'), 'Show courses now')
    await user.click(screen.getByRole('button', { name: 'Отправить сообщение' }))
    expect(screen.getByText('Show courses now')).toBeInTheDocument()
    expect(screen.getByText('Проверяю твои учебные данные.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Отправить сообщение' })).toBeDisabled()

    const originalHistory = getAssistantConversation.getMockImplementation()
    assert(originalHistory)
    let finishHistory: (() => void) | undefined
    getAssistantConversation.mockImplementation(async (...args: unknown[]) => {
      await new Promise<void>((resolve) => {
        finishHistory = resolve
      })
      return originalHistory(...args)
    })
    await act(async () =>
      resolveChat?.({
        data: { intent: 'list_courses', status: 'ok', reply: 'Your courses are ready.' },
        response: { ok: true, status: 200 },
      }),
    )
    expect(await screen.findByText('Your courses are ready.')).toBeInTheDocument()
    expect(screen.getAllByText('Show courses now')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Отправить сообщение' })).toBeDisabled()
    await waitFor(() => expect(finishHistory).toBeDefined())
    await act(async () => finishHistory?.())
    await waitFor(() => expect(screen.getByPlaceholderText('Спроси BYTAN…')).toBeEnabled())
    expect(screen.getAllByText('Your courses are ready.')).toHaveLength(1)
    expect(screen.getAllByText('Show courses now')).toHaveLength(1)
    getAssistantConversation.mockImplementation(originalHistory)
    const revision = [...savedConversations.values()][0]?.revision
    chatWithAssistant.mockResolvedValue({
      data: { intent: 'list_courses', status: 'ok', reply: 'Your follow-up is ready.' },
      response: { ok: true, status: 200 },
    })
    await user.type(screen.getByPlaceholderText('Спроси BYTAN…'), 'Show another course')
    await user.click(screen.getByRole('button', { name: 'Отправить сообщение' }))
    expect(await screen.findByText('Your follow-up is ready.')).toBeInTheDocument()
    expect(chatWithAssistant).toHaveBeenLastCalledWith({
      body: expect.objectContaining({ revision }),
    })
    expect(screen.getAllByText('Your courses are ready.')).toHaveLength(1)
  })

  it('keeps the reading position when a response arrives after scrolling up', async () => {
    const user = userEvent.setup()
    let resolveChat: ((value: unknown) => void) | undefined
    chatWithAssistant.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveChat = resolve
        }),
    )
    const { container } = await renderPage('sdu_platform')
    const thread = container.querySelector('.chat-thread')
    assert(thread instanceof HTMLElement)
    Object.defineProperties(thread, {
      scrollHeight: { configurable: true, value: 1200 },
      clientHeight: { configurable: true, value: 400 },
    })
    await user.type(screen.getByPlaceholderText('Спроси BYTAN…'), 'Show my courses')
    await user.click(screen.getByRole('button', { name: 'Отправить сообщение' }))
    expect(thread.scrollTop).toBe(1200)
    thread.scrollTop = 100
    fireEvent.scroll(thread)
    await act(async () =>
      resolveChat?.({
        data: { intent: 'list_courses', status: 'ok', reply: 'Courses received.' },
        response: { ok: true, status: 200 },
      }),
    )
    expect(await screen.findByText('Courses received.')).toBeInTheDocument()
    expect(thread.scrollTop).toBe(100)
  })

  it('does not present fixture courses or timetable claims for an SDU Platform account', async () => {
    await renderPage('sdu_platform')

    expect(screen.getByText('Здравствуйте! Что хотите сделать?')).toBeInTheDocument()
    expect(
      screen.queryByText(/Database Systems|Software Engineering|Project Management/),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText(/Machine Learning|Data Visualization|Mobile Development/),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/I found|elective group|conflicts/)).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Собрать расписание/ })).toBeInTheDocument()

    expect(
      screen.getByText('Предпросмотр расписания · Регистрируйся в SDU вручную'),
    ).toBeInTheDocument()
    expect(
      (await screen.findAllByText('Выбери курсы, чтобы собрать расписание'))[0],
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('textbox', { name: 'Твой комментарий к плану' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Conflicts')).not.toBeInTheDocument()
    expect(screen.queryByText(/INF321|INF322|INF451|INF431|INF432|INF433/)).not.toBeInTheDocument()
  })

  it('walks the required -> elective flow to the completion message', async () => {
    const user = userEvent.setup()
    await renderPage()

    await answerRequired(user)
    expect(
      screen.getByText('Choose one course from the Data Science elective group.'),
    ).toBeInTheDocument()

    await answerElective(user)
    expect(screen.getByText(/Your semester is complete/)).toBeInTheDocument()
    // The compact canvas reflects the draft, without claiming registration is verified.
    const schedule = screen.getByRole('region', { name: 'Расписание семестра' })
    expect(within(schedule).getByText(/Все секции выбраны/)).toBeInTheDocument()
    expect(within(schedule).getByText(/доступность регистрации не проверены/)).toBeInTheDocument()
  })

  it('does not complete the semester with only a partial required answer', async () => {
    const user = userEvent.setup()
    await renderPage()

    await user.click(screen.getByRole('checkbox', { name: /Database Systems/ }))
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    expect(screen.queryByText(/Your semester is complete/)).not.toBeInTheDocument()
  })

  it('reopening a question starts from what was committed, not from an abandoned draft', async () => {
    const user = userEvent.setup()
    await renderPage()

    // Ticked, then skipped. Nothing was committed, so nothing may come back with the question.
    await user.click(screen.getByRole('checkbox', { name: /Database Systems/ }))
    await user.click(screen.getByRole('button', { name: 'Skip' }))
    await user.click(screen.getByRole('button', { name: 'Change' }))

    expect(screen.getByRole('checkbox', { name: /Database Systems/ })).not.toBeChecked()

    // Answered for real, with free text. Reopening pre-ticks what is actually on the timetable —
    // and only that, so the free-text row is not replaying the last answer either.
    await user.click(screen.getByRole('checkbox', { name: /Database Systems/ }))
    await user.type(screen.getByLabelText('Your own answer'), 'evening sections')
    await user.click(screen.getByRole('button', { name: 'Submit' }))
    await user.click(screen.getByRole('button', { name: 'Change' }))

    expect(screen.getByRole('checkbox', { name: /Database Systems/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Software Engineering/ })).not.toBeChecked()
    expect(screen.getByLabelText('Your own answer')).toHaveValue('')
  })

  it('echoes a composer message as a user bubble and clears the input', async () => {
    const user = userEvent.setup()
    await renderPage()

    const input = screen.getByPlaceholderText('Спроси BYTAN…')
    await user.type(input, 'What electives are left?')
    await user.click(screen.getByRole('button', { name: 'Отправить сообщение' }))

    await screen.findByText('What electives are left?')
    expect(input).toHaveValue('')
  })

  it('does not send an empty composer message', async () => {
    const user = userEvent.setup()
    await renderPage()

    await user.click(screen.getByRole('button', { name: 'Отправить сообщение' }))

    // Nothing to echo, and the assistant's scripted first message is unaffected.
    expect(screen.getByText(/I found/, { selector: 'p' })).toBeInTheDocument()
  })

  it('keeps a completed chat answered after switching away and back', async () => {
    const user = userEvent.setup()
    await renderPage()

    await answerRequired(user)
    await answerElective(user)
    expect(screen.getByText(/Your semester is complete/)).toBeInTheDocument()

    const sidebar = screen.getByLabelText('История чатов и профиль')
    await user.click(within(sidebar).getByRole('button', { name: 'Новый чат' }))
    expect(screen.getByRole('button', { name: 'Submit' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Fall semester plan' }))

    // The first chat's timetable is still complete, and its questions must read back as answered
    // (a summary list), not reopen as a pending question the student has to redo.
    expect(screen.getByText(/Your semester is complete/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument()
  })

  it('keeps the preview comment in its own chat while the page is open', async () => {
    const user = userEvent.setup()
    await renderPage()

    const note = () => screen.getByRole('textbox', { name: 'Твой комментарий к плану' })
    await user.type(note(), 'Prefer a free Friday')
    const sidebar = screen.getByLabelText('История чатов и профиль')
    await user.click(within(sidebar).getByRole('button', { name: 'Новый чат' }))
    expect(note()).toHaveValue('')

    await user.type(note(), 'Try morning sections')
    await user.click(screen.getByRole('button', { name: 'Fall semester plan' }))
    expect(note()).toHaveValue('Prefer a free Friday')

    await user.click(screen.getByRole('button', { name: 'Semester plan 2' }))
    expect(note()).toHaveValue('Try morning sections')
  })

  it('keeps a draft in the chat it was started in', async () => {
    const user = userEvent.setup()
    await renderPage()

    // Chat 1 is answered in full: three required sections and an elective are on its timetable.
    await answerRequired(user)
    await answerElective(user)
    expect(screen.getByText(/Your semester is complete/)).toBeInTheDocument()

    // Chat 2 gets one tick and no submit — an answer the student walked away from.
    const sidebar = screen.getByLabelText('История чатов и профиль')
    await user.click(within(sidebar).getByRole('button', { name: 'Новый чат' }))
    await user.click(screen.getByRole('checkbox', { name: /Database Systems/ }))

    await user.click(screen.getByRole('button', { name: 'Fall semester plan' }))
    expect(screen.getByText(/Your semester is complete/)).toBeInTheDocument()

    // Reopening chat 1's answer must offer chat 1's three committed sections. The other chat's
    // abandoned tick has no business here: submitting it would cut this timetable down to one.
    await user.click(screen.getAllByRole('button', { name: 'Change' })[0] as HTMLElement)

    for (const course of REQUIRED_COURSES) {
      expect(screen.getByRole('checkbox', { name: new RegExp(course) })).toBeChecked()
    }

    await user.click(screen.getByRole('button', { name: 'Submit' }))
    const schedule = screen.getByRole('region', { name: 'Расписание семестра' })
    expect(within(schedule).getByText(/Пример плана · выбрано секций: 4/)).toBeInTheDocument()
  })

  it('leaves a draft in its own chat when the student moves between them', async () => {
    const user = userEvent.setup()
    await renderPage()
    const sidebar = screen.getByLabelText('История чатов и профиль')
    const tick = (course: string) => screen.getByRole('checkbox', { name: new RegExp(course) })

    // A tick in chat 1, never submitted.
    await user.click(tick('Database Systems'))

    // A brand new chat starts from nothing — the other chat's draft does not come along.
    await user.click(within(sidebar).getByRole('button', { name: 'Новый чат' }))
    expect(tick('Database Systems')).not.toBeChecked()
    await user.click(tick('Software Engineering'))

    // Each chat keeps its own answer in progress, across as many switches as it takes.
    await user.click(screen.getByRole('button', { name: 'Fall semester plan' }))
    expect(tick('Database Systems')).toBeChecked()
    expect(tick('Software Engineering')).not.toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Semester plan 2' }))
    expect(tick('Software Engineering')).toBeChecked()
    expect(tick('Database Systems')).not.toBeChecked()
  })

  it('clicking the chat you are already in changes nothing', async () => {
    const user = userEvent.setup()
    await renderPage()
    const openOwnChat = () => user.click(screen.getByRole('button', { name: 'Fall semester plan' }))

    // An answer in progress survives it — the row is a no-op, not a reload of the last snapshot.
    await user.click(screen.getByRole('checkbox', { name: /Database Systems/ }))
    await openOwnChat()
    expect(screen.getByRole('checkbox', { name: /Database Systems/ })).toBeChecked()

    // And so does a submitted one, with the timetable it put on the schedule.
    await user.click(screen.getByRole('button', { name: 'Submit' }))
    await openOwnChat()

    expect(
      screen.getByText('Choose one course from the Data Science elective group.'),
    ).toBeInTheDocument()
    const schedule = screen.getByRole('region', { name: 'Расписание семестра' })
    expect(within(schedule).getByText(/Пример плана · выбрано секций: 1/)).toBeInTheDocument()
  })

  it('collapsed rail: the logo takes the top slot and the toggle stays keyboard-operable', async () => {
    const user = userEvent.setup()
    await renderPage()

    const sidebar = screen.getByLabelText('История чатов и профиль')
    await user.click(within(sidebar).getByRole('button', { name: 'Свернуть историю' }))

    const toggle = within(sidebar).getByRole('button', { name: 'Открыть историю' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    // Both the mark and the "Open history" chevron are in that slot; which of the two is painted
    // is `.rail-toggle-*` in the page stylesheet (hover/focus on a pointer device, the chevron
    // outright under `@media (hover: none)`). Both are decorative, so the button keeps one name.
    const mark = toggle.querySelector('img')
    expect(mark).not.toBeNull()
    expect(mark).toHaveAttribute('src', '/brand/bytan-mark.svg')
    expect(toggle.querySelector('.rail-toggle-chevron')).not.toBeNull()
    expect(within(toggle).queryByRole('img')).not.toBeInTheDocument()

    // Focus is half of that reveal, so the button has to take it and act on a keypress. (Whether
    // the cross-fade actually paints is a CSS question jsdom cannot answer — see the PR notes.)
    toggle.focus()
    expect(toggle).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(within(sidebar).getByRole('button', { name: 'Свернуть историю' })).toBeInTheDocument()
  })

  it('brand: the logo reaches the rail, the phone top bar and both assistant avatars, all decorative', async () => {
    const user = userEvent.setup()
    const { container } = await renderPage()

    const MARK = 'img[src="/brand/bytan-mark.svg"]'
    const sidebar = screen.getByLabelText('История чатов и профиль')
    // The phone header is `sm:hidden` — styled away above 640px, but still in the DOM for jsdom.
    const phoneBar = screen.getByRole('button', { name: 'Открыть историю чатов' }).closest('header')
    assert(phoneBar, 'the phone top bar should be a <header>')

    // Rail header + phone top bar + the first assistant turn's avatar. jsdom reports 1024px, so
    // the rail starts open and its header — not the collapse toggle — is what carries the mark.
    expect(container.querySelectorAll(MARK)).toHaveLength(3)
    expect(sidebar.querySelectorAll(MARK)).toHaveLength(1)
    expect(phoneBar.querySelectorAll(MARK)).toHaveLength(1)

    // The second assistant turn only exists once the first question is answered, so the fourth
    // mark has to be driven to: asserting it on first paint would pass with that avatar deleted.
    await answerRequired(user)
    expect(container.querySelectorAll(MARK)).toHaveLength(4)
    expect(sidebar.querySelectorAll(MARK)).toHaveLength(1)
    expect(phoneBar.querySelectorAll(MARK)).toHaveLength(1)

    // All four are decorative: `alt=""` keeps an `<img>` out of the accessibility tree, so no
    // avatar or mark announces the product name beside the wordmark that already does. (The
    // `queryAllByRole` line is the weaker half — a lucide `<svg>` has no `img` role to begin
    // with — so the `alt` assertion below is what actually holds the marks to it.)
    expect(screen.queryAllByRole('img')).toHaveLength(0)
    container.querySelectorAll(MARK).forEach((mark) => expect(mark).toHaveAttribute('alt', ''))
  })

  it('opens the account menu from the sidebar, and the profile is an item inside it', async () => {
    const user = userEvent.setup()
    await renderPage()

    // The bottom row is the account menu's trigger (docs/design/account-menu.md); the profile is
    // one item in, and opens as a dialog over this page rather than navigating away from it.
    const trigger = await screen.findByRole('button', { name: /Твой аккаунт/ })
    expect(screen.queryByRole('link', { name: /Your profile/ })).not.toBeInTheDocument()

    await user.click(trigger)

    const profile = screen.getByRole('menuitem', { name: 'Профиль' })
    expect(profile).toHaveAttribute('href', '/?panel=profile')
    // Focus lands there on open, so it is still a two-keystroke path.
    expect(profile).toHaveFocus()
  })

  it('Profile opens as a dialog over the chat, and closing it keeps the conversation', async () => {
    const user = userEvent.setup()
    await renderPage()

    await answerRequired(user)

    await user.click(screen.getByRole('button', { name: /Твой аккаунт/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Профиль' }))

    expect(screen.getByRole('dialog', { name: 'Your profile and settings' })).toBeInTheDocument()
    expect(await screen.findByText('Information Systems')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // A /profile route used to unmount this page, and the answered question went with it.
    expect(
      screen.getByText('Choose one course from the Data Science elective group.'),
    ).toBeInTheDocument()
  })

  /**
   * Below 1024px the conversation is the only pane on screen. Everything above this point runs
   * here too — the shared `matchMedia` stub answers "no" to every query (src/test/setup.ts).
   */
  describe('below 1024px', () => {
    it('keeps the schedule reachable from the thread, by keyboard', async () => {
      const user = userEvent.setup()
      await renderPage()

      // The canvas is not beside the conversation at this width, so closing it leaves the thread
      // entry as the way back in. `Hide schedule` lives in the `sm:` header; jsdom keeps it in the
      // DOM, and below 640px the thread entry is the *only* way in at all.
      await user.click(screen.getByRole('button', { name: 'Скрыть расписание' }))
      expect(screen.queryByRole('region', { name: 'Расписание семестра' })).not.toBeInTheDocument()

      const entry = screen.getByRole('button', { name: /Расписание семестра/ })
      entry.focus()
      expect(entry).toHaveFocus()
      await user.keyboard('{Enter}')

      expect(screen.getByRole('region', { name: 'Расписание семестра' })).toBeInTheDocument()
    })

    /**
     * `pane-arriving` is what carries the transition (RegistrationAssistantPage.css) — jsdom has no
     * layout, so the class is the only handle a page test has on it. Focus on the receiving pane's
     * heading is the same statement made to a screen reader.
     */
    describe('switching panes', () => {
      afterEach(() => {
        vi.restoreAllMocks()
      })

      it('brings the conversation back when the schedule is collapsed', async () => {
        const user = userEvent.setup()
        await renderPage()

        await user.click(screen.getByRole('button', { name: 'Свернуть расписание' }))

        expect(
          screen.queryByRole('region', { name: 'Расписание семестра' }),
        ).not.toBeInTheDocument()
        expect(screen.getByRole('region', { name: 'Ассистент регистрации' })).toHaveClass(
          'pane-arriving',
        )
        expect(
          screen.getByRole('heading', { level: 1, name: 'Ассистент регистрации' }),
        ).toHaveFocus()
      })

      it('brings the schedule in when it is opened from the thread', async () => {
        const user = userEvent.setup()
        await renderPage()

        await user.click(screen.getByRole('button', { name: 'Свернуть расписание' }))
        await user.click(screen.getByRole('button', { name: /Расписание семестра/ }))

        expect(screen.getByRole('region', { name: 'Расписание семестра' })).toHaveClass(
          'pane-arriving',
        )
        expect(screen.getByRole('heading', { level: 2, name: 'Расписание семестра' })).toHaveFocus()
        // The conversation is the pane leaving. Only what arrives moves.
        expect(screen.getByRole('region', { name: 'Ассистент регистрации' })).not.toHaveClass(
          'pane-arriving',
        )
      })

      /**
       * `canvasOpen` can move without a switch, and above 1024px a switch records nothing — so the
       * pane on screen and the last thing recorded drift apart. Focus must not depend on that
       * having changed; these two are the paths where it had not.
       */
      it('moves focus on a switch back to a pane opened without one', async () => {
        const user = userEvent.setup()
        await renderPage()

        await user.click(screen.getByRole('button', { name: 'Свернуть расписание' }))
        // `New chat` opens the schedule on its own. The rail's copy and the phone header's are the
        // same control at two widths; either will do.
        const [newChat] = screen.getAllByRole('button', { name: 'Новый чат' })
        assert(newChat, 'the workspace should offer a New chat control')
        await user.click(newChat)
        await user.click(screen.getByRole('button', { name: 'Свернуть расписание' }))

        expect(
          screen.getByRole('heading', { level: 1, name: 'Ассистент регистрации' }),
        ).toHaveFocus()
      })

      it('moves focus after the viewport has been to desktop and back', async () => {
        stubViewport(360)
        const user = userEvent.setup()
        await renderPage()

        await user.click(screen.getByRole('button', { name: 'Свернуть расписание' }))
        await user.click(screen.getByRole('button', { name: /Расписание семестра/ }))
        resizeTo(1440)
        await user.click(screen.getByRole('button', { name: 'Скрыть расписание' }))
        resizeTo(360)
        await user.click(screen.getByRole('button', { name: /Расписание семестра/ }))

        expect(screen.getByRole('heading', { level: 2, name: 'Расписание семестра' })).toHaveFocus()
      })

      it('drops the transition class when the arrival finishes, not before', async () => {
        const user = userEvent.setup()
        await renderPage()

        await user.click(screen.getByRole('button', { name: 'Свернуть расписание' }))
        const chat = screen.getByRole('region', { name: 'Ассистент регистрации' })
        expect(chat).toHaveClass('pane-arriving')

        // The question card's own animations bubble through the pane and are not its arrival.
        fireEvent.animationEnd(screen.getByRole('button', { name: 'Submit' }))
        expect(chat).toHaveClass('pane-arriving')

        fireEvent.animationEnd(chat)
        expect(chat).not.toHaveClass('pane-arriving')
      })

      /**
       * The schedule's own bubbling source, and the one that will bite first: a landed section
       * runs `land` (260ms) inside a pane running `pane` (220ms), and the shorter of the two is
       * already a token away — `pop` is 140ms.
       */
      it('a landing section does not end the schedule pane arrival', async () => {
        const user = userEvent.setup()
        await renderPage()
        await answerRequired(user)

        await user.click(screen.getByRole('button', { name: 'Свернуть расписание' }))
        await user.click(screen.getByRole('button', { name: /Расписание семестра/ }))

        const schedule = screen.getByRole('region', { name: 'Расписание семестра' })
        expect(schedule).toHaveClass('pane-arriving')

        const [landed] = within(schedule).getAllByText(/INF321/)
        assert(landed, 'the answered sections should have landed in the schedule')
        const row = landed.closest('li')
        assert(row, 'a landed section should be a row in the timetable')

        fireEvent.animationEnd(row)
        expect(schedule).toHaveClass('pane-arriving')

        fireEvent.animationEnd(schedule)
        expect(schedule).not.toHaveClass('pane-arriving')
      })

      it('reduced motion: the pane arrives with no transition, and still takes focus', async () => {
        stubReducedMotion()
        const user = userEvent.setup()
        await renderPage()

        await user.click(screen.getByRole('button', { name: 'Свернуть расписание' }))

        expect(screen.getByRole('region', { name: 'Ассистент регистрации' })).not.toHaveClass(
          'pane-arriving',
        )
        expect(
          screen.getByRole('heading', { level: 1, name: 'Ассистент регистрации' }),
        ).toHaveFocus()

        await user.click(screen.getByRole('button', { name: /Расписание семестра/ }))

        const schedule = screen.getByRole('region', { name: 'Расписание семестра' })
        expect(schedule).toBeInTheDocument()
        expect(schedule).not.toHaveClass('pane-arriving')
        expect(screen.getByRole('heading', { level: 2, name: 'Расписание семестра' })).toHaveFocus()
      })
    })
  })

  /**
   * At 1024px and up the schedule canvas is beside the conversation. That is a markup decision
   * taken from `matchMedia`, so it only executes with the 1024px query answering yes — which is
   * what this block arranges. The open question's placement is not one: it is docked at every
   * width (see "the docked question" below).
   */
  describe('at 1024px and up', () => {
    beforeEach(() => {
      stubViewport(1440)
    })

    afterEach(() => {
      vi.restoreAllMocks()
    })

    /**
     * A tablet rotating, or a window snapped to half the screen, re-renders the whole page.
     * Anything the student had ticked but not yet submitted has to survive that, or the layout
     * quietly throws away their decision.
     */
    it('keeps unsubmitted ticks when the viewport crosses the breakpoint, both ways', async () => {
      const user = userEvent.setup()
      await renderPage()

      await user.click(screen.getByRole('checkbox', { name: /Database Systems/ }))
      await user.click(screen.getByRole('checkbox', { name: /Software Engineering/ }))
      await user.type(screen.getByLabelText('Your own answer'), 'evening sections if possible')

      resizeTo(360)

      // The question is where it always is, and it is still the student's answer.
      expect(composerDock()).toContainElement(screen.getByRole('button', { name: 'Submit' }))
      expect(screen.getByRole('checkbox', { name: /Database Systems/ })).toBeChecked()
      expect(screen.getByRole('checkbox', { name: /Software Engineering/ })).toBeChecked()
      expect(screen.getByRole('checkbox', { name: /Project Management/ })).not.toBeChecked()
      expect(screen.getByLabelText('Your own answer')).toHaveValue('evening sections if possible')

      // And back, without the ticks made on the way changing anything either.
      await user.click(screen.getByRole('checkbox', { name: /Project Management/ }))
      resizeTo(1440)

      expect(composerDock()).toContainElement(screen.getByRole('button', { name: 'Submit' }))
      for (const course of REQUIRED_COURSES) {
        expect(screen.getByRole('checkbox', { name: new RegExp(course) })).toBeChecked()
      }

      // What is submitted is what the student actually ticked, across both layouts.
      await user.click(screen.getByRole('button', { name: 'Submit' }))

      expect(
        screen.getByText('Choose one course from the Data Science elective group.'),
      ).toBeInTheDocument()
      // The answered record carries the free text too, so nothing typed on the other side of the
      // breakpoint was dropped on the way.
      expect(screen.getByText('evening sections if possible')).toBeInTheDocument()
      // All three reached the timetable — including the one ticked at the other width.
      const schedule = screen.getByRole('region', { name: 'Расписание семестра' })
      expect(within(schedule).getByText(/Пример плана · выбрано секций: 3/)).toBeInTheDocument()
    })

    it('drops the thread schedule card while the canvas is beside the conversation', async () => {
      const user = userEvent.setup()
      await renderPage()

      // The canvas is open, so the conversation must not carry a second schedule card.
      expect(screen.getByRole('region', { name: 'Расписание семестра' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Расписание семестра/ })).not.toBeInTheDocument()

      // Closed, nothing else in the thread leads to it, so the card comes back.
      await user.click(screen.getByRole('button', { name: 'Скрыть расписание' }))

      expect(screen.getByRole('button', { name: /Расписание семестра/ })).toBeInTheDocument()
    })

    it('rearranges the row without a pane transition, and leaves focus on the toggle', async () => {
      const user = userEvent.setup()
      await renderPage()

      // Nothing is replaced here — both panes stay on screen — so neither arrives, and a student
      // who opened the schedule to glance at it keeps the keyboard on the control they pressed.
      const toggle = screen.getByRole('button', { name: 'Скрыть расписание' })
      await user.click(toggle)
      await user.click(toggle)

      expect(toggle).toHaveFocus()
      expect(screen.getByRole('region', { name: 'Расписание семестра' })).not.toHaveClass(
        'pane-arriving',
      )
      expect(screen.getByRole('region', { name: 'Ассистент регистрации' })).not.toHaveClass(
        'pane-arriving',
      )
    })
  })

  /**
   * One placement, at every width (BYTAN-69). jsdom has no layout, so a width only reaches the
   * page through `matchMedia` — and after this change nothing about the placement reads it; these
   * three widths are the ones the design system names, and the ones the removed
   * breakpoint-conditional markup used to branch on.
   */
  describe('the docked question', () => {
    afterEach(() => {
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    })

    for (const width of [360, 768, 1440]) {
      it(`sits above the composer at ${width}px, never in the thread`, async () => {
        stubViewport(width)
        const user = userEvent.setup()
        await renderPage()

        const submit = screen.getByRole('button', { name: 'Submit' })
        expect(composerDock()).toContainElement(submit)
        expect(requiredTurn()).not.toContainElement(submit)

        // The next question has to follow the same rule — asserting only the first one would pass
        // with the elective question left in the turn that asks it.
        await answerRequired(user)

        const next = screen.getByRole('button', { name: 'Submit' })
        expect(composerDock()).toContainElement(next)
        expect(electiveTurn()).not.toContainElement(next)
        // The answered one stays in the thread, as the record of what was decided there.
        expect(requiredTurn()).toContainElement(screen.getByRole('button', { name: 'Change' }))
      })

      /**
       * The dock takes its height out of the thread. Nothing is hidden behind it only if the
       * thread is taken to its newest turn when a question opens — before this, the message asking
       * the question and the student's own message above it were left below the shortened
       * viewport, clipped mid-sentence.
       *
       * jsdom lays nothing out and reports `scrollHeight: 0` for every element, so the thread is
       * given a height to scroll within. Whether pixels actually move is a browser question, and
       * the screenshots on the PR are what answer it.
       */
      it(`takes the thread to the newest turn when a question opens at ${width}px`, async () => {
        stubViewport(width)
        const user = userEvent.setup()
        await renderPage()

        const thread = conversationThread()
        Object.defineProperty(thread, 'scrollHeight', { value: 1200, configurable: true })
        thread.scrollTop = 0

        await answerRequired(user)

        expect(thread.scrollTop).toBe(1200)
      })
    }

    it('stays put when the viewport crosses 1024px, in both directions', async () => {
      stubViewport(1440)
      await renderPage()

      const dockedSubmit = () =>
        expect(composerDock()).toContainElement(screen.getByRole('button', { name: 'Submit' }))

      dockedSubmit()
      resizeTo(360)
      dockedSubmit()
      resizeTo(1440)
      dockedSubmit()
    })

    it('observes nothing: a docked question cannot scroll out of view', async () => {
      // The pending-question affordance was driven by an `IntersectionObserver` on the card in the
      // thread. Both are gone, and this is what says so: a page that still watched the card would
      // construct one.
      const observed = vi.fn()
      class IntersectionObserverStub {
        constructor() {
          observed()
        }
        observe() {
          observed()
        }
        unobserve() {}
        disconnect() {}
        takeRecords(): IntersectionObserverEntry[] {
          return []
        }
      }
      vi.stubGlobal('IntersectionObserver', IntersectionObserverStub)
      stubViewport(1440)
      const user = userEvent.setup()
      await renderPage()

      await answerRequired(user)

      expect(observed).not.toHaveBeenCalled()
      expect(
        screen.queryByRole('button', { name: /One question is waiting/ }),
      ).not.toBeInTheDocument()
    })
  })
})

/**
 * What the boot intro (features/boot-intro) needs from this page. The hooks are data attributes
 * with no accessible handle, so they are queried directly.
 */
describe('RegistrationAssistantPage as a boot intro landing', () => {
  it('exposes its brand lockups as the place the mark and wordmark land', async () => {
    const { container } = await renderPage()

    const rail = container.querySelector('#chat-history')
    assert(rail)
    const mark = rail.querySelector('[data-bi="tMark"]')
    expect(mark).toHaveAttribute('src', '/brand/bytan-mark.svg')
    expect(mark).toHaveAttribute('data-bi-viewbox', '240 395 544 232')
    const word = rail.querySelector('[data-bi="tWord"]')
    expect(word).toHaveTextContent('BYTAN')
    expect(word).toHaveClass('brand-wordmark')

    // The phone header carries the same lockup for the widths where the rail is a drawer.
    expect(container.querySelectorAll('[data-bi="tWord"]')).toHaveLength(2)
  })

  it('keeps every lockup outside the staggered regions, so the landing spot never moves', async () => {
    const { container } = await renderPage()

    const lockups = container.querySelectorAll('[data-bi="tMark"], [data-bi="tWord"]')
    expect(lockups.length).toBeGreaterThan(0)
    for (const el of lockups) expect(el.closest('[data-bi-layer]')).toBeNull()
  })

  it('marks the regions that build up around it, none inside another', async () => {
    const { container } = await renderPage()

    const layers = [...container.querySelectorAll<HTMLElement>('[data-bi-layer]')]
    expect(new Set(layers.map((el) => el.dataset.biLayer))).toEqual(
      new Set(['0', '1', '2', '3', '4']),
    )
    // Nested regions would multiply each other's opacity and the inner one could never lead.
    for (const layer of layers) expect(layer.parentElement?.closest('[data-bi-layer]')).toBeNull()

    expect(screen.getByRole('navigation', { name: 'Чаты' })).toHaveAttribute('data-bi-layer', '1')
    expect(container.querySelector('#schedule-canvas')).toHaveAttribute('data-bi-layer', '2')
    expect(screen.getByPlaceholderText('Спроси BYTAN…').closest('form')).toHaveAttribute(
      'data-bi-layer',
      '4',
    )
  })
})

const LIVE_SECTION = {
  id: 'CSS410-03N',
  course_code: 'CSS410',
  kind: 'N',
  number: '03',
  instructor: 'Live Test Teacher',
  slots: [
    { weekday: 'monday', start: '09:15:00', end: '10:35:00', room: 'C-201' },
    { weekday: 'sunday', start: '13:20:00', end: '14:10:00', room: 'D-402' },
  ],
  capacity: 30,
  enrolled: 10,
  free_seats: 20,
}
const LIVE_OTHER = { ...LIVE_SECTION, id: 'CSS410-04N', number: '04', instructor: 'Other Teacher' }
function setupSavedDraft() {
  let saved = {
    id: 'draft-a',
    title: 'Saved SDU plan',
    revision: 1,
    updated_at: '2026-10-07T04:00:00Z',
    data_source: 'live',
    course_codes: [] as string[],
    section_ids: [] as string[],
    sections: [] as (typeof LIVE_SECTION)[],
    preferences: {},
    note: '',
    sections_fetched_at: { CSS410: '2026-10-07T04:00:00Z' },
    missing_section_ids: [],
    validation: {
      valid: false,
      complete: false,
      conflicts: [],
      missing_schedule_section_ids: [],
      missing_kinds: [],
      duplicate_kinds: [],
      full_section_ids: [],
      unknown_capacity_section_ids: [],
      required_free_day_section_ids: [],
      unavailable_courses: [],
      eligibility: [],
      prerequisites_known: false,
      section_combination_known: false,
    },
  }
  const ok = (data: unknown) => ({ data, response: { ok: true, status: 200 } })
  listAssistantDrafts.mockImplementation(async () =>
    ok({
      items: [
        {
          id: saved.id,
          title: saved.title,
          revision: saved.revision,
          data_source: 'live',
          updated_at: saved.updated_at,
        },
      ],
    }),
  )
  getAssistantDraft.mockImplementation(async () => ok(saved))
  updateAssistantDraft.mockImplementation(
    async ({
      body,
    }: {
      body: { section_ids?: string[]; preferences?: object; note?: string; course_codes?: string[] }
    }) => {
      saved = {
        ...saved,
        ...body,
        revision: saved.revision + 1,
        sections: (body.section_ids ?? saved.section_ids).flatMap((id) =>
          [LIVE_SECTION, LIVE_OTHER].filter((section) => section.id === id),
        ),
      }
      return ok(saved)
    },
  )
  checkAssistantDraft.mockImplementation(async () => ok(saved))
  buildAssistantDraft.mockImplementation(async () =>
    ok({
      draft: saved,
      alternatives: {
        found: true,
        combinations_examined: 2,
        search_complete: true,
        timetables: [
          {
            sections: [LIVE_OTHER],
            score: 1,
            scores: [
              {
                signal: 'free_days',
                contribution: 1,
                weight: 1,
                satisfied: true,
                detail: 'Friday is free',
              },
            ],
          },
        ],
      },
    }),
  )
  chatWithAssistant.mockResolvedValue(
    ok({
      intent: 'list_sections',
      status: 'ok',
      reply: 'Choose a section.',
      course_codes: ['CSS410'],
      section_details: [LIVE_SECTION, LIVE_OTHER],
      sections_fetched_at: saved.sections_fetched_at,
    }),
  )
  return { read: () => saved }
}
async function askForLiveSections(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByPlaceholderText('Спроси BYTAN…'), 'Show sections for CSS410')
  await user.click(screen.getByRole('button', { name: 'Отправить сообщение' }))
  await screen.findByRole('region', { name: 'Секции CSS410' })
}

it('offers Rename and Delete for each saved chat and keeps the plan after deletion', async () => {
  const user = userEvent.setup()
  setupSavedDraft()
  await renderPage('sdu_platform')
  await screen.findByRole('button', { name: 'Saved SDU plan' })
  await askForLiveSections(user)
  expect(screen.queryByRole('button', { name: 'Delete chat history' })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Deleted chats' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Действия с «Saved SDU plan»' }))
  await user.click(screen.getByRole('menuitem', { name: 'Переименовать' }))
  const name = screen.getByRole('textbox', { name: 'Переименовать «Saved SDU plan»' })
  await user.clear(name)
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('от 1 до 100 символов')
  await user.type(name, 'My plan')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'My plan' })).toBeInTheDocument())
  expect(updateAssistantConversation).toHaveBeenCalledWith({
    path: { conversation_id: 'chat-draft-a' },
    body: { title: 'My plan', revision: 3 },
  })
  await user.click(screen.getByRole('button', { name: 'Действия с «My plan»' }))
  await user.click(screen.getByRole('menuitem', { name: 'Удалить' }))
  await waitFor(() =>
    expect(screen.queryByRole('region', { name: 'Секции CSS410' })).not.toBeInTheDocument(),
  )
  expect(deleteAssistantConversation).toHaveBeenCalledWith({
    path: { conversation_id: 'chat-draft-a' },
  })
  expect(
    screen.queryByRole('textbox', { name: 'Твой комментарий к плану' }),
  ).not.toBeInTheDocument()
  expect(screen.getByText(/Чат не выбран/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  expect(savedConversations.has('chat-draft-a')).toBe(false)
  expect(archivedConversations.get('chat-draft-a')?.turns.length).toBeGreaterThan(0)
  createAssistantConversation.mockResolvedValueOnce({
    error: { error: { code: 'unavailable', message: 'Try again' } },
    response: { ok: false, status: 503 },
  })
  await user.click(screen.getByRole('button', { name: 'Начать чат для этого плана' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Не удалось начать чат для этого плана',
  )
  await user.click(screen.getByRole('button', { name: 'Начать чат для этого плана' }))
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Saved SDU plan' })).toHaveAttribute(
      'aria-current',
      'page',
    ),
  )
  expect(createAssistantDraft).not.toHaveBeenCalled()
  expect(createAssistantConversation).toHaveBeenCalledWith({ body: { draft_id: 'draft-a' } })
})

it('does not show deleted chats after reopening the workspace', async () => {
  const user = userEvent.setup()
  setupSavedDraft()
  const page = await renderPage('sdu_platform')
  await screen.findByRole('button', { name: 'Saved SDU plan' })
  await user.click(screen.getByRole('button', { name: 'Действия с «Saved SDU plan»' }))
  await user.click(screen.getByRole('menuitem', { name: 'Удалить' }))
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Saved SDU plan' })).not.toBeInTheDocument(),
  )
  page.unmount()
  await renderPage('sdu_platform', undefined, '/?chat=new&draft=draft-a')
  expect(screen.queryByRole('region', { name: 'Deleted chats' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  expect(
    await screen.findByRole('button', { name: 'Начать чат для этого плана' }),
  ).toBeInTheDocument()
})

it('deletes an inactive saved chat without switching the active chat', async () => {
  const user = userEvent.setup()
  setupSavedDraft()
  savedConversations.set('chat-other', {
    id: 'chat-other',
    draft_id: 'draft-a',
    title: 'Other plan',
    revision: 1,
    data_source: 'live',
    updated_at: '2026-10-07T04:00:00Z',
    turns: [],
  })
  await renderPage('sdu_platform')
  await user.click(screen.getByRole('button', { name: 'Saved SDU plan' }))
  await user.click(screen.getByRole('button', { name: 'Действия с «Other plan»' }))
  await user.click(screen.getByRole('menuitem', { name: 'Удалить' }))
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Other plan' })).not.toBeInTheDocument(),
  )
  expect(screen.getByRole('button', { name: 'Saved SDU plan' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  expect(deleteAssistantConversation).toHaveBeenCalledWith({
    path: { conversation_id: 'chat-other' },
  })
  await waitFor(() =>
    expect(
      within(screen.getByLabelText('История чатов и профиль')).getByRole('button', {
        name: 'Новый чат',
      }),
    ).toHaveFocus(),
  )
})

it('refreshes a changed chat after rename conflict and saves on retry', async () => {
  const user = userEvent.setup()
  setupSavedDraft()
  await renderPage('sdu_platform')
  await screen.findByRole('button', { name: 'Saved SDU plan' })
  updateAssistantConversation.mockImplementationOnce(async () => {
    const chat = savedConversations.get('chat-draft-a')
    if (chat) chat.revision += 1
    return {
      error: { error: { code: 'conversation_revision_conflict', message: 'Chat changed' } },
      response: { ok: false, status: 409 },
    }
  })
  await user.click(screen.getByRole('button', { name: 'Действия с «Saved SDU plan»' }))
  await user.click(screen.getByRole('menuitem', { name: 'Переименовать' }))
  const name = screen.getByRole('textbox', { name: 'Переименовать «Saved SDU plan»' })
  await user.clear(name)
  await user.type(name, 'New title')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Загружена последняя версия')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'New title' })).toBeInTheDocument())
  expect(updateAssistantConversation).toHaveBeenCalledTimes(2)
  const firstRevision = updateAssistantConversation.mock.calls[0]?.[0].body.revision
  const secondRevision = updateAssistantConversation.mock.calls[1]?.[0].body.revision
  expect(secondRevision).toBe(firstRevision + 1)
})

it('renames and deletes a mock chat through its own menu', async () => {
  const user = userEvent.setup()
  await renderPage()
  await user.click(
    within(screen.getByLabelText('История чатов и профиль')).getByRole('button', {
      name: 'Новый чат',
    }),
  )
  const first = screen.getByRole('button', { name: 'Fall semester plan' })
  await user.click(screen.getByRole('button', { name: 'Действия с «Fall semester plan»' }))
  await user.click(screen.getByRole('menuitem', { name: 'Переименовать' }))
  await user.clear(screen.getByRole('textbox', { name: 'Переименовать «Fall semester plan»' }))
  await user.type(
    screen.getByRole('textbox', { name: 'Переименовать «Fall semester plan»' }),
    'Earlier plan',
  )
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(screen.getByRole('button', { name: 'Earlier plan' })).toBeInTheDocument()
  expect(first).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Действия с «Earlier plan»' }))
  await user.click(screen.getByRole('menuitem', { name: 'Удалить' }))
  expect(screen.queryByRole('button', { name: 'Earlier plan' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Semester plan 2' })).toBeInTheDocument()
})

it('replaces the last mock chat with a clean active chat', async () => {
  const user = userEvent.setup()
  await renderPage()
  await user.type(screen.getByPlaceholderText('Спроси BYTAN…'), 'Old message')
  await user.click(screen.getByRole('button', { name: 'Отправить сообщение' }))
  expect(screen.getByText('Old message')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Действия с «Fall semester plan»' }))
  await user.click(screen.getByRole('menuitem', { name: 'Удалить' }))
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Semester plan 2' })).toHaveAttribute(
      'aria-current',
      'page',
    ),
  )
  expect(screen.queryByText('Old message')).not.toBeInTheDocument()
  expect(screen.getByPlaceholderText('Спроси BYTAN…')).toHaveValue('')
})

it('isolates saved canvas and chat messages when the account changes', async () => {
  const user = userEvent.setup()
  setupSavedDraft()
  const view = await renderPage('sdu_platform')
  await screen.findByRole('button', { name: 'Saved SDU plan' })
  await askForLiveSections(user)
  listAssistantDrafts.mockResolvedValue({
    data: { items: [] },
    response: { ok: true, status: 200 },
  })
  listAssistantConversations.mockResolvedValue({
    data: { items: [] },
    response: { ok: true, status: 200 },
  })
  getAssistantConversation.mockResolvedValue({
    error: { error: { code: 'not_found', message: 'No chat with this id.' } },
    response: { ok: false, status: 404 },
  })
  getAssistantDraft.mockResolvedValue({
    error: { error: { code: 'not_found', message: 'No saved plan with this id.' } },
    response: { ok: false, status: 404 },
  })
  act(() =>
    view.queryClient.setQueryData(['auth', 'account'], {
      id: 'another-student',
      email: 'another@sdu.edu.kz',
      profile_source: 'sdu_platform',
    }),
  )
  await screen.findByText('Не удалось загрузить или обновить историю чатов.')
  expect(screen.queryByRole('button', { name: 'Remove CSS410-03N' })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Секции CSS410' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Расписание семестра/ }))
  expect(
    screen.queryByRole('textbox', { name: 'Твой комментарий к плану' }),
  ).not.toBeInTheDocument()
})

it('retries New chat with its already-created plan and preserves the current chat until success', async () => {
  const user = userEvent.setup()
  const store = setupSavedDraft()
  await renderPage('sdu_platform')
  await askForLiveSections(user)
  const sidebar = screen.getByLabelText('История чатов и профиль')
  const composer = screen.getByPlaceholderText('Спроси BYTAN…')
  await user.type(composer, 'Unsent message')
  const next = {
    ...store.read(),
    id: 'fresh-draft',
    title: 'Fresh plan',
    sections: [],
    section_ids: [],
    course_codes: [],
    note: '',
  }
  createAssistantDraft.mockResolvedValue({ data: next, response: { ok: true, status: 201 } })
  getAssistantDraft.mockImplementation(async ({ path }: { path: { draft_id: string } }) => ({
    data: path.draft_id === next.id ? next : store.read(),
    response: { ok: true, status: 200 },
  }))
  createAssistantConversation.mockResolvedValueOnce({
    error: { error: { code: 'unavailable', message: 'Network interrupted' } },
    response: { ok: false, status: 503 },
  })
  await user.click(within(sidebar).getByRole('button', { name: 'Новый чат' }))
  await screen.findByRole('button', { name: 'Повторить создание чата' })
  expect(within(sidebar).getByRole('button', { name: 'Saved SDU plan' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  expect(screen.getByRole('region', { name: 'Секции CSS410' })).toBeInTheDocument()
  expect(composer).toHaveValue('Unsent message')
  expect(createAssistantDraft).toHaveBeenCalledTimes(1)
  chatWithAssistant.mockResolvedValueOnce({
    data: { intent: 'unsupported', status: 'ok', reply: 'Old chat still works.' },
    response: { ok: true, status: 200 },
  })
  await user.click(screen.getByRole('button', { name: 'Отправить сообщение' }))
  expect(await screen.findByText('Old chat still works.')).toBeInTheDocument()
  expect(composer).toHaveValue('')
  await user.click(screen.getByRole('button', { name: 'Повторить создание чата' }))
  await waitFor(() =>
    expect(within(sidebar).getByRole('button', { name: 'Fresh plan' })).toHaveAttribute(
      'aria-current',
      'page',
    ),
  )
  await waitFor(() =>
    expect(within(sidebar).getByRole('button', { name: 'Saved SDU plan' })).toBeEnabled(),
  )
  expect(createAssistantDraft).toHaveBeenCalledTimes(1)
  expect(createAssistantConversation).toHaveBeenLastCalledWith({
    body: { draft_id: 'fresh-draft' },
  })
  expect(screen.queryByRole('region', { name: 'Секции CSS410' })).not.toBeInTheDocument()
  expect(composer).toHaveValue('')
  await user.click(within(sidebar).getByRole('button', { name: 'Saved SDU plan' }))
  expect(await screen.findByRole('region', { name: 'Секции CSS410' })).toBeInTheDocument()
})

describe('guided assistant flow', () => {
  function guidedResponse(stage: 'courses' | 'preferences' | 'complete') {
    return {
      intent: 'build_timetable',
      status: 'ok',
      reply: `Stage: ${stage}`,
      flow: {
        stage,
        language: 'ru',
        selected_course_codes: stage === 'courses' ? [] : ['CSS410'],
        draft_course_codes: [],
      },
      question:
        stage === 'complete'
          ? null
          : {
              id: `question-${stage}`,
              stage,
              prompt: stage === 'courses' ? 'Выберите предметы' : 'Какие предпочтения?',
              mode: 'multi',
              allow_other: true,
              optional: stage === 'preferences',
              options:
                stage === 'courses'
                  ? [{ id: 'CSS410', title: 'CSS410 — Algorithms' }]
                  : [
                      { id: 'after_10', title: 'После 10:00' },
                      { id: 'any', title: 'Без предпочтений' },
                    ],
            },
      preferences: { earliest_start: '10:00:00' },
      ...(stage === 'complete'
        ? {
            timetables: {
              found: true,
              combinations_examined: 1,
              timetables: [{ sections: [LIVE_SECTION], score: 1, scores: [] }],
            },
          }
        : {}),
    }
  }
  it('starts once in StrictMode, asks questions, downloads the preview without saving and resumes after reload', async () => {
    stubViewport(1440)
    const user = userEvent.setup()
    const store = setupSavedDraft()
    chatWithAssistant.mockImplementation(async ({ body }: { body: AssistantTurnRequest }) => ({
      data: guidedResponse(
        body.answer?.question_id === 'question-courses'
          ? 'preferences'
          : body.answer?.question_id === 'question-preferences'
            ? 'complete'
            : 'courses',
      ),
    }))
    let view = await renderPage('sdu_platform')
    expect(
      [...savedConversations.values()]
        .flatMap((chat) => chat.turns)
        .filter((turn) => turn.action === 'start'),
    ).toHaveLength(1)
    expect(screen.queryByText('Require free days (hard)')).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /Собрать расписание/ }))
    await user.click(screen.getByRole('button', { name: 'Продолжить' }))
    await screen.findByRole('checkbox', { name: /CSS410 — Algorithms/ })
    await user.click(screen.getByRole('checkbox', { name: /CSS410 — Algorithms/ }))
    await user.type(screen.getByLabelText('Свой ответ'), 'Утром')
    view.unmount()
    view = await renderPage('sdu_platform')
    expect(screen.getByRole('checkbox', { name: /CSS410 — Algorithms/ })).toBeChecked()
    expect(screen.getByLabelText('Свой ответ')).toHaveValue('Утром')
    expect(
      [...savedConversations.values()]
        .flatMap((chat) => chat.turns)
        .filter((turn) => turn.action === 'start'),
    ).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Продолжить' }))
    await screen.findByRole('checkbox', { name: /После 10:00/ })
    const questionActions = screen.getByRole('button', { name: 'Назад' }).closest('[role="group"]')
    assert(questionActions instanceof HTMLElement)
    expect(
      within(questionActions).getByRole('button', { name: 'Собрать расписание' }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /После 10:00/ }))
    await user.click(screen.getByRole('checkbox', { name: /Без предпочтений/ }))
    expect(screen.getByRole('checkbox', { name: /После 10:00/ })).not.toBeChecked()
    await user.click(screen.getByRole('checkbox', { name: /После 10:00/ }))
    expect(screen.getByRole('checkbox', { name: /Без предпочтений/ })).not.toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Собрать расписание' }))
    const canvas = screen.getByRole('region', { name: 'Расписание семестра' })
    expect(
      await within(canvas).findByRole('button', {
        name: /Download timetable|Скачать расписание|Кестені жүктеу/,
      }),
    ).toBeEnabled()
    expect(
      within(canvas).getByText('Предпросмотр · Скачай или сделай скриншот'),
    ).toBeInTheDocument()
    expect(within(canvas).getByRole('region', { name: 'Weekly meeting grid' })).toBeInTheDocument()
    expect(within(canvas).queryByRole('button', { name: 'Список' })).not.toBeInTheDocument()
    expect(store.read().section_ids).toEqual([])
    expect(updateAssistantDraft).not.toHaveBeenCalled()
    await user.click(
      within(canvas).getByRole('button', {
        name: /Download timetable|Скачать расписание|Кестені жүктеу/,
      }),
    )
    expect(downloadScheduleImage).toHaveBeenCalledWith(
      [LIVE_SECTION],
      expect.any(Array),
      expect.any(String),
    )
    expect(updateAssistantDraft).not.toHaveBeenCalled()
    expect(store.read().section_ids).toEqual([])
    expect(within(canvas).getByRole('region', { name: 'Weekly meeting grid' })).toBeInTheDocument()
    view.unmount()
  })
  it('bounds readable summaries without truncating structured course IDs or custom answers', async () => {
    stubViewport(1440)
    const user = userEvent.setup()
    setupSavedDraft()
    const courses = guidedResponse('courses')
    const title = `CSS410 — ${'Long course title '.repeat(50)}`
    assert(courses.question)
    courses.question.options = [{ id: 'CSS410', title }]
    chatWithAssistant
      .mockResolvedValueOnce({ data: courses })
      .mockResolvedValue({ data: guidedResponse('preferences') })
    await renderPage('sdu_platform')
    await user.click(screen.getByRole('radio', { name: /Собрать расписание/ }))
    await user.click(screen.getByRole('button', { name: 'Продолжить' }))
    await screen.findByRole('checkbox', { name: /CSS410 — Long/ })
    await user.click(screen.getByRole('checkbox', { name: /CSS410 — Long/ }))
    fireEvent.change(screen.getByLabelText('Свой ответ'), {
      target: { value: 'Custom '.repeat(260) },
    })
    await user.click(screen.getByRole('button', { name: 'Продолжить' }))
    await screen.findByRole('checkbox', { name: /После 10:00/ })
    const request = chatWithAssistant.mock.calls.at(-1)?.[0].body
    expect(request.message).toHaveLength(2000)
    expect(request.answer.selected).toEqual(['CSS410'])
    expect(request.answer.other).toBe('Custom '.repeat(260).trim())
  })
})

describe('native assistant clarification', () => {
  const questionId = 'b'.repeat(32)

  function questionResponse(): AssistantChatResponse {
    return {
      intent: 'build_timetable',
      status: 'ok',
      reply: 'Уточните условие для пятницы.',
      preferences: { preferred_free_days: ['friday'] },
      course_codes: ['CSS410'],
      tools_called: ['ask_question'],
      question: {
        id: questionId,
        purpose: 'clarification',
        stage: 'preferences',
        prompt: 'Пятница обязательно должна быть свободной?',
        mode: 'single',
        allow_other: false,
        options: [
          { id: 'required', title: 'Обязательно' },
          { id: 'preferred', title: 'Желательно' },
        ],
      },
    }
  }

  function previewResponse(): AssistantChatResponse {
    return {
      intent: 'build_timetable',
      status: 'ok',
      reply: 'Вариант готов для просмотра.',
      course_codes: ['CSS410'],
      tools_called: ['build_timetable'],
      preferences: { required_free_days: ['friday'] },
      timetables: {
        found: true,
        combinations_examined: 1,
        search_complete: true,
        timetables: [{ sections: [LIVE_SECTION], score: 1, scores: [] }],
      },
    }
  }

  async function requestSchedule(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByPlaceholderText(/BYTAN/), 'Собери расписание со свободной пятницей')
    await user.click(
      screen.getByRole('button', { name: /Отправить сообщение|Send message|Хабарлама жіберу/ }),
    )
    await screen.findByRole('radio', { name: 'Обязательно' })
  }

  it.each([
    {
      language: 'en',
      continueLabel: 'Continue',
      buildLabel: 'Build schedule',
      backLabel: 'Back',
      placeholder: 'Ask BYTAN…',
      disclaimer: 'BYTAN can make mistakes. Review your schedule before registration.',
      schedule: 'Semester schedule',
    },
    {
      language: 'kk',
      continueLabel: 'Жалғастыру',
      buildLabel: 'Кесте құру',
      backLabel: 'Артқа',
      placeholder: 'BYTAN-нан сұра…',
      disclaimer: 'BYTAN қателесуі мүмкін. Тіркелер алдында кестеңді тексер.',
      schedule: 'Семестр кестесі',
    },
  ] as const)(
    'restores and answers a $language clarification using its response language without guided flow',
    async ({
      language,
      continueLabel,
      buildLabel,
      backLabel,
      placeholder,
      disclaimer,
      schedule,
    }) => {
      stubViewport(1440)
      const user = userEvent.setup()
      setupSavedDraft()
      const response = { ...questionResponse(), language }
      expect(response.flow).toBeUndefined()
      chatWithAssistant
        .mockResolvedValueOnce({ data: response })
        .mockResolvedValueOnce({ data: { ...previewResponse(), language } })
      let view = await renderPage('sdu_platform')
      await requestSchedule(user)

      const dock = composerDock()
      expect(within(dock).getByPlaceholderText(placeholder)).toBeInTheDocument()
      expect(screen.getByText(disclaimer)).toBeInTheDocument()
      expect(within(dock).getByRole('button', { name: continueLabel })).toBeDisabled()
      expect(within(dock).queryByRole('button', { name: buildLabel })).not.toBeInTheDocument()
      expect(within(dock).queryByRole('button', { name: backLabel })).not.toBeInTheDocument()
      expect(within(dock).queryByRole('button', { name: 'Продолжить' })).not.toBeInTheDocument()
      await user.click(within(dock).getByRole('radio', { name: 'Обязательно' }))
      view.unmount()
      view = await renderPage('sdu_platform')

      expect(await screen.findByRole('radio', { name: 'Обязательно' })).toBeChecked()
      await user.click(within(composerDock()).getByRole('button', { name: continueLabel }))
      const canvas = screen.getByRole('region', { name: schedule })
      await within(canvas).findByRole('button', {
        name: /Download timetable|Скачать расписание|Кестені жүктеу/,
      })
      expect(chatWithAssistant.mock.calls.at(-1)?.[0].body).toMatchObject({
        language,
        answer: { question_id: questionId, selected: ['required'] },
      })
      expect(chatWithAssistant).toHaveBeenCalledTimes(2)
      expect(updateAssistantDraft).not.toHaveBeenCalled()
      view.unmount()
    },
  )

  it('continues with the server question and option IDs, then previews without saving', async () => {
    stubViewport(1440)
    const user = userEvent.setup()
    const store = setupSavedDraft()
    chatWithAssistant
      .mockResolvedValueOnce({ data: questionResponse() })
      .mockResolvedValueOnce({ data: previewResponse() })
    await renderPage('sdu_platform')
    await requestSchedule(user)

    expect(
      within(screen.getByRole('region', { name: 'Ассистент регистрации' })).queryByRole('heading', {
        name: 'Draft preferences',
      }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Спроси BYTAN' })).toHaveAttribute(
      'autocomplete',
      'off',
    )
    const dock = composerDock()
    const submit = within(dock).getByRole('button', { name: 'Продолжить' })
    expect(submit).toBeDisabled()
    expect(
      within(dock).queryByRole('button', { name: 'Собрать расписание' }),
    ).not.toBeInTheDocument()
    expect(within(dock).queryByRole('button', { name: 'Назад' })).not.toBeInTheDocument()
    await user.click(within(dock).getByRole('radio', { name: 'Обязательно' }))
    await user.click(submit)

    const canvas = screen.getByRole('region', { name: 'Расписание семестра' })
    expect(
      await within(canvas).findByRole('button', {
        name: /Download timetable|Скачать расписание|Кестені жүктеу/,
      }),
    ).toBeEnabled()
    expect(
      within(canvas).getByText('Предпросмотр · Скачай или сделай скриншот'),
    ).toBeInTheDocument()
    const request = chatWithAssistant.mock.calls.at(-1)?.[0].body
    expect(request.answer).toEqual({ question_id: questionId, selected: ['required'] })
    expect(request.message).toBe('Обязательно')
    expect(request.request_id).not.toBe(chatWithAssistant.mock.calls[0]?.[0].body.request_id)
    expect(
      within(composerDock()).queryByRole('button', { name: 'Продолжить' }),
    ).not.toBeInTheDocument()
    expect(store.read().section_ids).toEqual([])
    expect(updateAssistantDraft).not.toHaveBeenCalled()
  })

  it('restores the pending card and local choice after reload, then sends a text answer unchanged', async () => {
    stubViewport(1440)
    const user = userEvent.setup()
    const store = setupSavedDraft()
    chatWithAssistant
      .mockResolvedValueOnce({ data: questionResponse() })
      .mockResolvedValueOnce({ data: previewResponse() })
    let view = await renderPage('sdu_platform')
    await requestSchedule(user)
    await user.click(screen.getByRole('radio', { name: 'Обязательно' }))
    view.unmount()
    view = await renderPage('sdu_platform')

    expect(await screen.findByRole('radio', { name: 'Обязательно' })).toBeChecked()
    expect(within(composerDock()).getByRole('button', { name: 'Продолжить' })).toBeEnabled()
    expect(chatWithAssistant).toHaveBeenCalledTimes(1)
    await user.type(screen.getByPlaceholderText('Спроси BYTAN…'), 'Пятница обязательно свободная')
    await user.click(screen.getByRole('button', { name: 'Отправить сообщение' }))
    const canvas = screen.getByRole('region', { name: 'Расписание семестра' })
    await within(canvas).findByRole('button', {
      name: /Download timetable|Скачать расписание|Кестені жүктеу/,
    })

    const request = chatWithAssistant.mock.calls.at(-1)?.[0].body
    expect(request.message).toBe('Пятница обязательно свободная')
    expect(request.answer).toBeUndefined()
    expect(request.action ?? 'message').toBe('message')
    expect(
      within(composerDock()).queryByRole('radio', { name: 'Обязательно' }),
    ).not.toBeInTheDocument()
    expect(store.read().section_ids).toEqual([])
    expect(updateAssistantDraft).not.toHaveBeenCalled()
    view.unmount()
  })

  it('keeps a cancelled question inactive after the server response and reload', async () => {
    const user = userEvent.setup()
    const store = setupSavedDraft()
    chatWithAssistant.mockResolvedValueOnce({ data: questionResponse() }).mockResolvedValueOnce({
      data: {
        intent: 'unsupported',
        status: 'insufficient_data',
        reply: 'Запрос отменён. Сохранённый план не изменён.',
        tools_called: [],
      } satisfies AssistantChatResponse,
    })
    let view = await renderPage('sdu_platform')
    await requestSchedule(user)
    await user.click(screen.getByRole('radio', { name: 'Обязательно' }))
    await user.type(screen.getByPlaceholderText('Спроси BYTAN…'), 'Отмени запрос')
    await user.click(screen.getByRole('button', { name: 'Отправить сообщение' }))
    await screen.findByText('Запрос отменён. Сохранённый план не изменён.')

    expect(chatWithAssistant.mock.calls.at(-1)?.[0].body.message).toBe('Отмени запрос')
    expect(chatWithAssistant.mock.calls.at(-1)?.[0].body.answer).toBeUndefined()
    expect(
      within(composerDock()).queryByRole('button', { name: 'Продолжить' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Обязательно' })).not.toBeInTheDocument()
    view.unmount()
    view = await renderPage('sdu_platform')

    await screen.findByText('Запрос отменён. Сохранённый план не изменён.')
    expect(
      within(composerDock()).queryByRole('button', { name: 'Продолжить' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Обязательно' })).not.toBeInTheDocument()
    expect(chatWithAssistant).toHaveBeenCalledTimes(2)
    expect(store.read().section_ids).toEqual([])
    expect(updateAssistantDraft).not.toHaveBeenCalled()
    view.unmount()
  })
})

describe('build canvas', () => {
  const signal = (name: string, satisfied: boolean, weight: number) => ({
    signal: name,
    satisfied,
    weight,
    contribution: satisfied ? weight : 0,
    detail: `backend detail of ${name}`,
  })
  const buildResponse = (timetables: object): AssistantChatResponse =>
    ({
      intent: 'build_timetable',
      status: 'ok',
      reply: 'Done.',
      language: 'en',
      course_codes: ['CSS410'],
      tools_called: ['build_timetable'],
      preferences: { earliest_start: '10:00:00', preferred_free_days: ['friday'] },
      timetables,
    }) as AssistantChatResponse

  async function sendBuildMessage(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByPlaceholderText(/BYTAN/), 'Build my timetable')
    await user.click(
      screen.getByRole('button', { name: /Отправить сообщение|Send message|Хабарлама жіберу/ }),
    )
  }

  it('shows the best variant with met and missed preferences, view-only wording and no apply control', async () => {
    stubViewport(1440)
    const user = userEvent.setup()
    setupSavedDraft()
    chatWithAssistant.mockResolvedValue({
      data: buildResponse({
        found: true,
        combinations_examined: 2,
        search_complete: true,
        timetables: [
          {
            sections: [LIVE_SECTION],
            score: 7,
            scores: [
              signal('earliest_start', true, 3),
              signal('free_friday', true, 4),
              signal('compactness', false, 1),
            ],
          },
          {
            sections: [LIVE_OTHER],
            score: 3,
            scores: [
              signal('earliest_start', true, 3),
              signal('free_friday', false, 4),
              signal('compactness', false, 1),
            ],
          },
        ],
      }),
    })
    await renderPage('sdu_platform')
    await sendBuildMessage(user)
    const canvas = screen.getByRole('region', { name: 'Semester schedule' })
    expect(
      await within(canvas).findByRole('button', {
        name: 'Variant 1, best match, 2 of 2 preferences met',
      }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(within(canvas).getByText('Best match')).toBeInTheDocument()
    expect(within(canvas).getAllByText('Met').length).toBeGreaterThan(0)
    expect(within(canvas).getAllByText('Missed').length).toBeGreaterThan(0)
    expect(within(canvas).getByText('Friday: no classes')).toBeInTheDocument()
    expect(within(canvas).getByText(/View only: nothing here is saved/)).toBeInTheDocument()
    const used = within(canvas).getByText('Preferences used').parentElement
    assert(used)
    expect(within(used).getByText('Earliest start: 10:00')).toBeInTheDocument()
    expect(within(used).getByText('Free day (preferred): Friday')).toBeInTheDocument()
    expect(within(canvas).getByRole('button', { name: 'Change preferences' })).toBeEnabled()
    expect(
      within(canvas).queryByRole('button', { name: /apply|choose this|save/i }),
    ).not.toBeInTheDocument()
    expect(updateAssistantDraft).not.toHaveBeenCalled()
    expect(screen.getAllByText(/CSS410 · N-03/).length).toBeGreaterThan(0)
  })

  it('names the set of courses that cannot be scheduled together', async () => {
    stubViewport(1440)
    const user = userEvent.setup()
    setupSavedDraft()
    chatWithAssistant.mockResolvedValue({
      data: buildResponse({
        found: false,
        combinations_examined: 0,
        blocking_course_sets: [
          { courses: ['CSS410', 'MAT101', 'PHY201'], explanation: 'No three of them fit.' },
        ],
      }),
    })
    await renderPage('sdu_platform')
    await sendBuildMessage(user)
    const canvas = screen.getByRole('region', { name: 'Semester schedule' })
    expect(
      await within(canvas).findByText(
        'These courses cannot be scheduled together: CSS410, MAT101, PHY201',
      ),
    ).toBeInTheDocument()
    expect(within(canvas).getByRole('button', { name: 'Change courses' })).toBeEnabled()
    expect(within(canvas).queryByText('No timetable yet')).not.toBeInTheDocument()
  })

  it('shows the incomplete-data state, not "No timetable yet", for an insufficient_data build', async () => {
    stubViewport(1440)
    const user = userEvent.setup()
    setupSavedDraft()
    chatWithAssistant.mockResolvedValue({
      data: {
        intent: 'build_timetable',
        status: 'insufficient_data',
        reply: 'Some sections have no times.',
        language: 'en',
        course_codes: ['CSS410'],
        reasons: ['CSS410-03N'],
        tools_called: ['build_timetable'],
      } satisfies AssistantChatResponse,
    })
    await renderPage('sdu_platform')
    await sendBuildMessage(user)
    const canvas = screen.getByRole('region', { name: 'Semester schedule' })
    expect(
      await within(canvas).findByText('Data incomplete: timetable not built'),
    ).toBeInTheDocument()
    expect(within(canvas).getByText('CSS410-03N')).toBeInTheDocument()
    expect(within(canvas).queryByText('No timetable yet')).not.toBeInTheDocument()
  })

  it('does not claim missing meeting data for an insufficient_data build without section ids', async () => {
    stubViewport(1440)
    const user = userEvent.setup()
    setupSavedDraft()
    chatWithAssistant.mockResolvedValue({
      data: {
        intent: 'build_timetable',
        status: 'insufficient_data',
        reply: 'Name the courses to build a timetable for.',
        language: 'en',
        reasons: [],
        tools_called: ['build_timetable'],
      } satisfies AssistantChatResponse,
    })
    await renderPage('sdu_platform')
    await sendBuildMessage(user)
    await screen.findByText('Name the courses to build a timetable for.')
    const canvas = screen.getByRole('region', { name: /Semester schedule|Расписание семестра/ })
    expect(
      within(canvas).queryByText('Data incomplete: timetable not built'),
    ).not.toBeInTheDocument()
    expect(within(canvas).queryByText(/no meeting times or seat capacity/)).not.toBeInTheDocument()
  })

  it('shows the building skeleton while the assistant works and nothing is on the canvas', async () => {
    stubViewport(1440)
    const user = userEvent.setup()
    setupSavedDraft()
    let finish: (value: unknown) => void = () => undefined
    chatWithAssistant.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    await renderPage('sdu_platform')
    await sendBuildMessage(user)
    const canvas = await screen.findByRole('region', {
      name: /Semester schedule|Расписание семестра/,
    })
    expect(
      await within(canvas).findByRole('status', {
        name: /Working on your request|Обрабатываем запрос/,
      }),
    ).toBeInTheDocument()
    await act(async () => {
      finish({
        data: buildResponse({
          found: false,
          combinations_examined: 0,
          blocking_pairs: [],
          unavailable_courses: ['CSS410'],
        }),
      })
    })
    await within(canvas).findByText(/Unavailable courses: CSS410/)
    expect(
      within(canvas).queryByRole('status', { name: /Working on your request/ }),
    ).not.toBeInTheDocument()
  })
})

describe('registration tools', () => {
  const toolResult = {
    intent: 'check_draft',
    status: 'insufficient_data',
    reply: 'Choose courses before checking your plan.',
    tools_called: ['get_student_context', 'check_draft'],
    flow: { stage: 'complete', language: 'ru', selected_course_codes: [], draft_course_codes: [] },
  }

  it('preserves typed text and question choices when opening and closing tools with the keyboard', async () => {
    const user = userEvent.setup()
    setupSavedDraft()
    await renderPage('sdu_platform')
    await user.type(screen.getByPlaceholderText('Спроси BYTAN…'), 'Keep Friday free')
    await user.click(screen.getByRole('radio', { name: /Собрать расписание/ }))
    const toggle = screen.getByRole('button', { name: 'Инструменты' })
    const restoreFocus = vi.spyOn(toggle, 'focus')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const tools = screen.getByRole('group', { name: 'Инструменты регистрации' })
    expect(within(tools).getAllByRole('button')).toHaveLength(5)
    await user.keyboard('{Shift>}{Tab}{/Shift}')
    expect(
      within(tools).getByRole('button', { name: 'Проверить контекст расписания' }),
    ).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(toggle).toHaveFocus()
    expect(restoreFocus).toHaveBeenLastCalledWith({ preventScroll: true })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('group', { name: 'Инструменты регистрации' })).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Собрать расписание/ })).toBeChecked()
    expect(screen.getByPlaceholderText('Спроси BYTAN…')).toHaveValue('Keep Friday free')
    expect(chatWithAssistant).not.toHaveBeenCalled()
  })

  it.each([
    ['Каталог курсов', 'list_courses'],
    ['Найти секции', 'list_sections'],
    ['Проверить пререквизиты', 'check_eligibility'],
    ['Собрать расписание', 'build_timetable'],
    ['Проверить контекст расписания', 'check_draft'],
  ] as const)(
    'runs %s as its typed action and restores it in saved history',
    async (label, tool) => {
      const user = userEvent.setup()
      setupSavedDraft()
      chatWithAssistant.mockResolvedValue({ data: toolResult })
      let view = await renderPage('sdu_platform')
      const composer = screen.getByPlaceholderText('Спроси BYTAN…')
      await user.type(composer, 'My unsent question')
      const toggle = screen.getByRole('button', { name: 'Инструменты' })
      const restoreFocus = vi.spyOn(toggle, 'focus')
      await user.click(toggle)
      await user.click(
        within(screen.getByRole('group', { name: 'Инструменты регистрации' })).getByRole('button', {
          name: label,
        }),
      )
      await screen.findAllByText(toolResult.reply)
      const body = chatWithAssistant.mock.calls.at(-1)?.[0].body
      expect(body).toMatchObject({ action: 'run_tool', tool, language: 'ru' })
      expect(body).not.toHaveProperty('message')
      expect(body).not.toHaveProperty('answer')
      expect(body).not.toHaveProperty('course_codes')
      expect(body).not.toHaveProperty('section_ids')
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      expect(toggle).toHaveFocus()
      expect(restoreFocus).toHaveBeenLastCalledWith({ preventScroll: true })
      expect(composer).toHaveValue('My unsent question')
      const activity = screen.getByRole('list', { name: 'Использованные инструменты' })
      expect(within(activity).getByText('Проверка контекста расписания')).toBeInTheDocument()
      expect(updateAssistantDraft).not.toHaveBeenCalled()
      view.unmount()
      view = await renderPage('sdu_platform')
      expect(screen.getByText(label, { exact: true })).toBeInTheDocument()
      expect(screen.getByRole('list', { name: 'Использованные инструменты' })).toBeInTheDocument()
      view.unmount()
    },
  )

  it('keeps tools inspectable but prevents duplicate actions while a result is pending', async () => {
    const user = userEvent.setup()
    setupSavedDraft()
    let finish: ((value: { data: typeof toolResult }) => void) | undefined
    chatWithAssistant.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    await renderPage('sdu_platform')
    const toggle = screen.getByRole('button', { name: 'Инструменты' })
    await user.click(toggle)
    await user.click(screen.getByRole('button', { name: 'Проверить контекст расписания' }))
    await waitFor(() => expect(chatWithAssistant).toHaveBeenCalledTimes(1))
    await user.click(toggle)
    const tools = screen.getByRole('group', { name: 'Инструменты регистрации' })
    for (const button of within(tools).getAllByRole('button')) expect(button).toBeDisabled()
    expect(
      screen.getByText('Дождись завершения текущей операции, чтобы запустить инструмент.'),
    ).toBeInTheDocument()
    await user.click(within(tools).getByRole('button', { name: 'Каталог курсов' }))
    expect(chatWithAssistant).toHaveBeenCalledTimes(1)
    await act(async () => finish?.({ data: toolResult }))
    await screen.findAllByText(toolResult.reply)
    await waitFor(() =>
      expect(within(tools).getByRole('button', { name: 'Каталог курсов' })).toBeEnabled(),
    )
  })

  it.each(['Повторить', 'Повторить сохранённое сообщение'])(
    'preserves the exact tool and request identity using %s',
    async (retryLabel) => {
      const user = userEvent.setup()
      setupSavedDraft()
      chatWithAssistant
        .mockRejectedValueOnce(new Error('Temporary tool failure'))
        .mockResolvedValue({ data: toolResult })
      const view = await renderPage('sdu_platform')
      await user.click(screen.getByRole('button', { name: 'Инструменты' }))
      await user.click(screen.getByRole('button', { name: 'Проверить контекст расписания' }))
      await screen.findByText('Temporary tool failure')
      const failed = chatWithAssistant.mock.calls.at(-1)?.[0].body
      if (retryLabel === 'Повторить сохранённое сообщение') {
        view.unmount()
        await renderPage('sdu_platform')
        expect(
          screen.getByText('Проверить контекст расписания', { exact: true }),
        ).toBeInTheDocument()
      }
      await user.click(screen.getByRole('button', { name: retryLabel }))
      await screen.findAllByText(toolResult.reply)
      expect(chatWithAssistant.mock.calls.at(-1)?.[0].body).toMatchObject({
        action: 'run_tool',
        tool: 'check_draft',
        request_id: failed.request_id,
      })
      expect(chatWithAssistant.mock.calls.at(-1)?.[0].body).not.toHaveProperty('message')
      expect(updateAssistantDraft).not.toHaveBeenCalled()
    },
  )
})

describe('intent-routed replies', () => {
  const eligibility = (language: 'ru' | 'kk' | 'en', reply: string): AssistantChatResponse => ({
    intent: 'check_eligibility',
    status: 'ok',
    reply,
    language,
    course_codes: ['INF451'],
    eligible: true,
    reasons: [],
    tools_called: ['check_eligibility'],
  })

  async function ask(user: ReturnType<typeof userEvent.setup>, text: string) {
    await user.type(screen.getByPlaceholderText(/BYTAN/), text)
    await user.click(
      screen.getByRole('button', { name: /Отправить сообщение|Send message|Хабарлама жіберу/ }),
    )
  }

  it('renders a kk reply with kk labels even though the browser language is ru', async () => {
    const user = userEvent.setup()
    setupSavedDraft()
    chatWithAssistant.mockResolvedValue({ data: eligibility('kk', 'INF451 курсын ала аласың.') })
    await renderPage('sdu_platform')
    await ask(user, 'INF451 курсын аламын ба?')
    await screen.findByText('INF451 курсын ала аласың.')
    expect(screen.getByText('Рұқсат: бар')).toBeInTheDocument()
    expect(screen.getByText('Пәндер: INF451')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Қолданылған құралдар' })).toBeInTheDocument()
    expect(screen.getByText('Пререквизиттерді тексеру')).toBeInTheDocument()
  })

  it('renders a ru reply with ru labels', async () => {
    const user = userEvent.setup()
    setupSavedDraft()
    chatWithAssistant.mockResolvedValue({ data: eligibility('ru', 'Курс INF451 доступен.') })
    await renderPage('sdu_platform')
    await ask(user, 'Можно ли мне взять курс INF451?')
    await screen.findByText('Курс INF451 доступен.')
    expect(screen.getByText('Допуск: есть')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Использованные инструменты' })).toBeInTheDocument()
  })

  it('keeps the language of each reply when a ru reply is followed by an en reply', async () => {
    const user = userEvent.setup()
    setupSavedDraft()
    chatWithAssistant
      .mockResolvedValueOnce({ data: eligibility('ru', 'Курс INF451 доступен.') })
      .mockResolvedValueOnce({ data: eligibility('en', 'You can take INF451.') })
    await renderPage('sdu_platform')
    await ask(user, 'Можно ли мне взять курс INF451?')
    await screen.findByText('Курс INF451 доступен.')
    await ask(user, 'Can I take INF451?')
    await screen.findByText('You can take INF451.')

    expect(screen.getByText('Допуск: есть')).toBeInTheDocument()
    expect(screen.getByText('Курсы: INF451')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Использованные инструменты' })).toBeInTheDocument()
    expect(screen.getByText('Eligibility: Eligible')).toBeInTheDocument()
    expect(screen.getByText('Courses: INF451')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Tools used' })).toBeInTheDocument()
  })

  it('shows the capabilities text and the goal menu for an out-of-scope request, with no verdict', async () => {
    const user = userEvent.setup()
    setupSavedDraft()
    chatWithAssistant.mockResolvedValue({
      data: {
        intent: 'unsupported',
        status: 'ok',
        language: 'ru',
        reply: 'Я помогаю с курсами, секциями, расписанием и допуском. Выберите, что сделать.',
        tools_called: [],
        question: {
          id: 'd'.repeat(32),
          stage: 'goal',
          purpose: 'clarification',
          prompt: 'Что хотите сделать?',
          mode: 'single',
          allow_other: false,
          options: [
            { id: 'list_courses', title: 'Показать курсы' },
            { id: 'list_sections', title: 'Найти секции' },
            { id: 'check_eligibility', title: 'Проверить допуск' },
            { id: 'build_timetable', title: 'Собрать расписание' },
            { id: 'check_draft', title: 'Проверить план' },
          ],
        },
      } satisfies AssistantChatResponse,
    })
    await renderPage('sdu_platform')
    await ask(user, 'Расскажи анекдот')
    await screen.findByText(/Я помогаю с курсами/)
    expect(within(composerDock()).getAllByRole('radio')).toHaveLength(5)
    expect(screen.queryByText(/^Допуск:/)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Курсы:/)).not.toBeInTheDocument()
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })

  it('continues a two-request clarification with only the narrowed options', async () => {
    const user = userEvent.setup()
    setupSavedDraft()
    chatWithAssistant
      .mockResolvedValueOnce({
        data: {
          intent: 'unsupported',
          status: 'ok',
          language: 'ru',
          reply: 'Вы просите о двух вещах. С чего начать?',
          tools_called: ['ask_question'],
          question: {
            id: 'e'.repeat(32),
            stage: 'goal',
            purpose: 'clarification',
            prompt: 'С чего начать?',
            mode: 'single',
            allow_other: false,
            options: [
              { id: 'list_sections', title: 'Показать места' },
              { id: 'build_timetable', title: 'Собрать расписание' },
            ],
          },
        } satisfies AssistantChatResponse,
      })
      .mockResolvedValueOnce({ data: eligibility('ru', 'Места показаны.') })
    await renderPage('sdu_platform')
    await ask(user, 'Покажи места и собери расписание для INF451')
    await screen.findByText('Вы просите о двух вещах. С чего начать?')
    const dock = composerDock()
    expect(within(dock).getAllByRole('radio')).toHaveLength(2)
    expect(screen.getByText('Уточняющий вопрос')).toBeInTheDocument()
    await user.click(within(dock).getByRole('radio', { name: 'Показать места' }))
    await user.click(within(dock).getByRole('button', { name: 'Продолжить' }))
    await screen.findByText('Места показаны.')
    expect(chatWithAssistant.mock.calls.at(-1)?.[0].body.answer).toEqual({
      question_id: 'e'.repeat(32),
      selected: ['list_sections'],
    })
  })

  it.each([
    ['ru', 'Проверка не выполнялась'],
    ['kk', 'Тексеру жүргізілмеді'],
    ['en', 'Nothing was checked'],
  ] as const)(
    'marks an insufficient_data reply in %s and not a normal one',
    async (language, label) => {
      const user = userEvent.setup()
      setupSavedDraft()
      chatWithAssistant
        .mockResolvedValueOnce({
          data: {
            intent: 'list_sections',
            status: 'insufficient_data',
            language,
            reply: 'Reply without a check.',
          } satisfies AssistantChatResponse,
        })
        .mockResolvedValueOnce({ data: eligibility(language, 'A checked answer.') })
      await renderPage('sdu_platform')
      await ask(user, 'Show quotas')
      await screen.findByText('Reply without a check.')
      const marker = screen.getByRole('note', { name: new RegExp(label) })
      expect(within(marker).getByText(label)).toBeInTheDocument()
      expect(marker.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')

      await ask(user, 'Can I take INF451?')
      await screen.findByText('A checked answer.')
      expect(screen.getAllByRole('note')).toHaveLength(1)
    },
  )
})
