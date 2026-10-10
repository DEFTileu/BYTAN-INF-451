import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  AssistantChatResponse,
  AssistantDraftRead,
  AssistantTurnRequest,
} from '@/api/generated'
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
  await screen.findByRole('button', { name: /Your account/ })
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
  const form = screen.getByPlaceholderText('Ask BYTAN…').closest('form')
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
    const account = screen.getByRole('button', { name: /Your account, Synthetic Student/ })
    expect(account).toHaveTextContent('Synthetic Student')
    expect(account).toHaveTextContent('student@sdu.edu.kz')
  })
  it('opens the course catalog from the bottom of the chat sidebar', async () => {
    const user = userEvent.setup()
    await renderPage()
    const sidebar = screen.getByLabelText('Chat history and profile')
    const courses = within(sidebar).getByRole('link', { name: 'Courses' })

    expect(courses).toHaveAttribute('href', '/courses')
    expect(courses.parentElement).toContainElement(
      within(sidebar).getByRole('button', { name: /Your account/ }),
    )
    await user.click(courses)
    expect(screen.getByRole('heading', { name: 'Course catalog' })).toBeInTheDocument()
  })

  it('shows the original chat and sidebar without the scripted question tool by default', async () => {
    vi.stubEnv('VITE_ENABLE_MOCK_QUESTION_TOOL', 'false')
    await renderPage()

    expect(screen.getByLabelText('Chat history and profile')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Registration assistant' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Ask BYTAN…')).toBeInTheDocument()
    expect(screen.getByText('Здравствуйте! Что хотите сделать?')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Database Systems/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument()

    chatWithAssistant.mockResolvedValue({
      data: { intent: 'unsupported', status: 'insufficient_data', reply: 'Name a course code.' },
    })
    const user = userEvent.setup()
    await user.type(screen.getByPlaceholderText('Ask BYTAN…'), 'What electives are left?')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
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
    await user.type(screen.getByPlaceholderText('Ask BYTAN…'), 'Show quotas INF302')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    const sections = await screen.findByRole('region', { name: 'INF302 sections' })
    expect(within(sections).getByText('Instructor: Test Instructor')).toBeInTheDocument()
    expect(within(sections).getByText('20 of 30 reported free')).toBeInTheDocument()
    expect(within(sections).getByText(/Received/)).toHaveTextContent(
      new Date(timestamp).toLocaleString(),
    )
    expect(within(sections).getByText('Seat data unavailable')).toBeInTheDocument()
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

    const input = screen.getByPlaceholderText('Ask BYTAN…')
    await user.type(input, '  Can I take INF302?  ')
    await user.click(screen.getByRole('button', { name: 'Send message' }))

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
    expect(screen.getByText('Eligibility: Eligible')).toBeInTheDocument()
    expect(screen.getByText('Courses: INF302')).toBeInTheDocument()
    expect(screen.getByText('INF302-01')).toBeInTheDocument()
    expect(
      screen.getByText(/Instructor, timetable and seat details were not returned/),
    ).toBeInTheDocument()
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

    const input = screen.getByPlaceholderText('Ask BYTAN…')
    await user.type(input, 'Show my sections')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Network unavailable')
    expect(input).toHaveValue('Show my sections')

    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(chatWithAssistant).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled()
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

    await user.type(screen.getByPlaceholderText('Ask BYTAN…'), 'List my courses')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    expect(await screen.findByText(/Chat switching is disabled/)).toBeInTheDocument()

    const sidebar = screen.getByLabelText('Chat history and profile')
    for (const button of within(sidebar).getAllByRole('button', { name: 'New chat' })) {
      expect(button).toBeDisabled()
      expect(button).toHaveAttribute('aria-describedby', 'chat-switching-note')
    }
    const chatRow = within(sidebar).getByRole('button', { name: 'New chat' })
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
    await user.type(screen.getByPlaceholderText('Ask BYTAN…'), 'Show courses now')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    expect(screen.getByText('Show courses now')).toBeInTheDocument()
    expect(screen.getByText('Checking your registration data.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled()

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
    expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled()
    await waitFor(() => expect(finishHistory).toBeDefined())
    await act(async () => finishHistory?.())
    await waitFor(() => expect(screen.getByPlaceholderText('Ask BYTAN…')).toBeEnabled())
    expect(screen.getAllByText('Your courses are ready.')).toHaveLength(1)
    expect(screen.getAllByText('Show courses now')).toHaveLength(1)
    getAssistantConversation.mockImplementation(originalHistory)
    const revision = [...savedConversations.values()][0]?.revision
    chatWithAssistant.mockResolvedValue({
      data: { intent: 'list_courses', status: 'ok', reply: 'Your follow-up is ready.' },
      response: { ok: true, status: 200 },
    })
    await user.type(screen.getByPlaceholderText('Ask BYTAN…'), 'Show another course')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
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
    await user.type(screen.getByPlaceholderText('Ask BYTAN…'), 'Show my courses')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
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
      screen.getByText(/BYTAN draft · 0 selected sections · Register manually in SDU/),
    ).toBeInTheDocument()
    expect(
      (await screen.findAllByText('Выберите курсы, чтобы собрать расписание'))[0],
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('textbox', { name: 'Your comment on this draft' }),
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
    const schedule = screen.getByRole('region', { name: 'Semester schedule' })
    expect(within(schedule).getByText(/Draft selections are complete/)).toBeInTheDocument()
    expect(
      within(schedule).getByText(/registration availability have not been verified/),
    ).toBeInTheDocument()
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

    const input = screen.getByPlaceholderText('Ask BYTAN…')
    await user.type(input, 'What electives are left?')
    await user.click(screen.getByRole('button', { name: 'Send message' }))

    await screen.findByText('What electives are left?')
    expect(input).toHaveValue('')
  })

  it('does not send an empty composer message', async () => {
    const user = userEvent.setup()
    await renderPage()

    await user.click(screen.getByRole('button', { name: 'Send message' }))

    // Nothing to echo, and the assistant's scripted first message is unaffected.
    expect(screen.getByText(/I found/, { selector: 'p' })).toBeInTheDocument()
  })

  it('keeps a completed chat answered after switching away and back', async () => {
    const user = userEvent.setup()
    await renderPage()

    await answerRequired(user)
    await answerElective(user)
    expect(screen.getByText(/Your semester is complete/)).toBeInTheDocument()

    const sidebar = screen.getByLabelText('Chat history and profile')
    await user.click(within(sidebar).getByRole('button', { name: 'New chat' }))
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

    const note = () => screen.getByRole('textbox', { name: 'Your comment on this draft' })
    await user.type(note(), 'Prefer a free Friday')
    const sidebar = screen.getByLabelText('Chat history and profile')
    await user.click(within(sidebar).getByRole('button', { name: 'New chat' }))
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
    const sidebar = screen.getByLabelText('Chat history and profile')
    await user.click(within(sidebar).getByRole('button', { name: 'New chat' }))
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
    const schedule = screen.getByRole('region', { name: 'Semester schedule' })
    expect(within(schedule).getByText(/Sample draft · 4 selected sections/)).toBeInTheDocument()
  })

  it('leaves a draft in its own chat when the student moves between them', async () => {
    const user = userEvent.setup()
    await renderPage()
    const sidebar = screen.getByLabelText('Chat history and profile')
    const tick = (course: string) => screen.getByRole('checkbox', { name: new RegExp(course) })

    // A tick in chat 1, never submitted.
    await user.click(tick('Database Systems'))

    // A brand new chat starts from nothing — the other chat's draft does not come along.
    await user.click(within(sidebar).getByRole('button', { name: 'New chat' }))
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
    const schedule = screen.getByRole('region', { name: 'Semester schedule' })
    expect(within(schedule).getByText(/Sample draft · 1 selected sections/)).toBeInTheDocument()
  })

  it('collapsed rail: the logo takes the top slot and the toggle stays keyboard-operable', async () => {
    const user = userEvent.setup()
    await renderPage()

    const sidebar = screen.getByLabelText('Chat history and profile')
    await user.click(within(sidebar).getByRole('button', { name: 'Collapse history' }))

    const toggle = within(sidebar).getByRole('button', { name: 'Open history' })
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

    expect(within(sidebar).getByRole('button', { name: 'Collapse history' })).toBeInTheDocument()
  })

  it('brand: the logo reaches the rail, the phone top bar and both assistant avatars, all decorative', async () => {
    const user = userEvent.setup()
    const { container } = await renderPage()

    const MARK = 'img[src="/brand/bytan-mark.svg"]'
    const sidebar = screen.getByLabelText('Chat history and profile')
    // The phone header is `sm:hidden` — styled away above 640px, but still in the DOM for jsdom.
    const phoneBar = screen.getByRole('button', { name: 'Open chat history' }).closest('header')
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
    const trigger = await screen.findByRole('button', { name: /Your account/ })
    expect(screen.queryByRole('link', { name: /Your profile/ })).not.toBeInTheDocument()

    await user.click(trigger)

    const profile = screen.getByRole('menuitem', { name: 'Profile' })
    expect(profile).toHaveAttribute('href', '/?panel=profile')
    // Focus lands there on open, so it is still a two-keystroke path.
    expect(profile).toHaveFocus()
  })

  it('Profile opens as a dialog over the chat, and closing it keeps the conversation', async () => {
    const user = userEvent.setup()
    await renderPage()

    await answerRequired(user)

    await user.click(screen.getByRole('button', { name: /Your account/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Profile' }))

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
      await user.click(screen.getByRole('button', { name: 'Hide schedule' }))
      expect(screen.queryByRole('region', { name: 'Semester schedule' })).not.toBeInTheDocument()

      const entry = screen.getByRole('button', { name: /Semester schedule/ })
      entry.focus()
      expect(entry).toHaveFocus()
      await user.keyboard('{Enter}')

      expect(screen.getByRole('region', { name: 'Semester schedule' })).toBeInTheDocument()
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

        await user.click(screen.getByRole('button', { name: 'Collapse schedule' }))

        expect(screen.queryByRole('region', { name: 'Semester schedule' })).not.toBeInTheDocument()
        expect(screen.getByRole('region', { name: 'Registration assistant' })).toHaveClass(
          'pane-arriving',
        )
        expect(
          screen.getByRole('heading', { level: 1, name: 'Registration assistant' }),
        ).toHaveFocus()
      })

      it('brings the schedule in when it is opened from the thread', async () => {
        const user = userEvent.setup()
        await renderPage()

        await user.click(screen.getByRole('button', { name: 'Collapse schedule' }))
        await user.click(screen.getByRole('button', { name: /Semester schedule/ }))

        expect(screen.getByRole('region', { name: 'Semester schedule' })).toHaveClass(
          'pane-arriving',
        )
        expect(screen.getByRole('heading', { level: 2, name: 'Semester schedule' })).toHaveFocus()
        // The conversation is the pane leaving. Only what arrives moves.
        expect(screen.getByRole('region', { name: 'Registration assistant' })).not.toHaveClass(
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

        await user.click(screen.getByRole('button', { name: 'Collapse schedule' }))
        // `New chat` opens the schedule on its own. The rail's copy and the phone header's are the
        // same control at two widths; either will do.
        const [newChat] = screen.getAllByRole('button', { name: 'New chat' })
        assert(newChat, 'the workspace should offer a New chat control')
        await user.click(newChat)
        await user.click(screen.getByRole('button', { name: 'Collapse schedule' }))

        expect(
          screen.getByRole('heading', { level: 1, name: 'Registration assistant' }),
        ).toHaveFocus()
      })

      it('moves focus after the viewport has been to desktop and back', async () => {
        stubViewport(360)
        const user = userEvent.setup()
        await renderPage()

        await user.click(screen.getByRole('button', { name: 'Collapse schedule' }))
        await user.click(screen.getByRole('button', { name: /Semester schedule/ }))
        resizeTo(1440)
        await user.click(screen.getByRole('button', { name: 'Hide schedule' }))
        resizeTo(360)
        await user.click(screen.getByRole('button', { name: /Semester schedule/ }))

        expect(screen.getByRole('heading', { level: 2, name: 'Semester schedule' })).toHaveFocus()
      })

      it('drops the transition class when the arrival finishes, not before', async () => {
        const user = userEvent.setup()
        await renderPage()

        await user.click(screen.getByRole('button', { name: 'Collapse schedule' }))
        const chat = screen.getByRole('region', { name: 'Registration assistant' })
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

        await user.click(screen.getByRole('button', { name: 'Collapse schedule' }))
        await user.click(screen.getByRole('button', { name: /Semester schedule/ }))

        const schedule = screen.getByRole('region', { name: 'Semester schedule' })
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

        await user.click(screen.getByRole('button', { name: 'Collapse schedule' }))

        expect(screen.getByRole('region', { name: 'Registration assistant' })).not.toHaveClass(
          'pane-arriving',
        )
        expect(
          screen.getByRole('heading', { level: 1, name: 'Registration assistant' }),
        ).toHaveFocus()

        await user.click(screen.getByRole('button', { name: /Semester schedule/ }))

        const schedule = screen.getByRole('region', { name: 'Semester schedule' })
        expect(schedule).toBeInTheDocument()
        expect(schedule).not.toHaveClass('pane-arriving')
        expect(screen.getByRole('heading', { level: 2, name: 'Semester schedule' })).toHaveFocus()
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
      const schedule = screen.getByRole('region', { name: 'Semester schedule' })
      expect(within(schedule).getByText(/Sample draft · 3 selected sections/)).toBeInTheDocument()
    })

    it('drops the thread schedule card while the canvas is beside the conversation', async () => {
      const user = userEvent.setup()
      await renderPage()

      // The canvas is open, so the conversation must not carry a second schedule card.
      expect(screen.getByRole('region', { name: 'Semester schedule' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Semester schedule/ })).not.toBeInTheDocument()

      // Closed, nothing else in the thread leads to it, so the card comes back.
      await user.click(screen.getByRole('button', { name: 'Hide schedule' }))

      expect(screen.getByRole('button', { name: /Semester schedule/ })).toBeInTheDocument()
    })

    it('rearranges the row without a pane transition, and leaves focus on the toggle', async () => {
      const user = userEvent.setup()
      await renderPage()

      // Nothing is replaced here — both panes stay on screen — so neither arrives, and a student
      // who opened the schedule to glance at it keeps the keyboard on the control they pressed.
      const toggle = screen.getByRole('button', { name: 'Hide schedule' })
      await user.click(toggle)
      await user.click(toggle)

      expect(toggle).toHaveFocus()
      expect(screen.getByRole('region', { name: 'Semester schedule' })).not.toHaveClass(
        'pane-arriving',
      )
      expect(screen.getByRole('region', { name: 'Registration assistant' })).not.toHaveClass(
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

    expect(screen.getByRole('navigation', { name: 'Conversations' })).toHaveAttribute(
      'data-bi-layer',
      '1',
    )
    expect(container.querySelector('#schedule-canvas')).toHaveAttribute('data-bi-layer', '2')
    expect(screen.getByPlaceholderText('Ask BYTAN…').closest('form')).toHaveAttribute(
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
  await user.type(screen.getByPlaceholderText('Ask BYTAN…'), 'Show sections for CSS410')
  await user.click(screen.getByRole('button', { name: 'Send message' }))
  await screen.findByRole('region', { name: 'CSS410 sections' })
  await user.click(await screen.findByRole('button', { name: 'Edit saved plan' }))
}
describe('live saved registration canvas', () => {
  it('selects real meetings, checks, previews and explicitly applies a variant, then removes it', async () => {
    const user = userEvent.setup()
    const store = setupSavedDraft()
    await renderPage('sdu_platform')
    await screen.findByRole('button', { name: 'Saved SDU plan' })
    await askForLiveSections(user)
    await user.click(screen.getByRole('button', { name: 'Add CSS410-03N to draft' }))
    const canvas = screen.getByRole('region', { name: 'Semester schedule' })
    expect(
      await within(canvas).findByRole('button', { name: 'Remove CSS410-03N' }),
    ).toBeInTheDocument()
    const weeklyTable = within(canvas).getByRole('region', { name: 'Weekly meeting grid' })
    expect(
      within(weeklyTable).getByRole('list', { name: 'Sunday grid meetings' }),
    ).toHaveTextContent('13:20–14:10')
    expect(
      within(weeklyTable).getByRole('list', { name: 'Sunday grid meetings' }),
    ).toHaveTextContent('D-402')
    expect(
      within(weeklyTable).getByRole('list', { name: 'Monday grid meetings' }),
    ).toHaveTextContent('09:15–10:35')
    expect(
      within(weeklyTable).getByRole('list', { name: 'Monday grid meetings' }),
    ).toHaveTextContent('C-201')
    expect(
      within(canvas).getByText('Not verified: prerequisites, required section combinations.'),
    ).toBeInTheDocument()
    await user.click(within(canvas).getByRole('button', { name: 'Check draft' }))
    expect(checkAssistantDraft).toHaveBeenCalledWith({ path: { draft_id: 'draft-a' } })
    await user.click(within(canvas).getByRole('button', { name: 'Build alternatives' }))
    const apply = await within(canvas).findByRole('button', { name: 'Apply variant 1' })
    expect(store.read().section_ids).toEqual(['CSS410-03N'])
    expect(updateAssistantDraft).toHaveBeenCalledTimes(1)
    expect(within(canvas).getByText('Friday is free')).toBeInTheDocument()
    await user.click(apply)
    expect(
      await within(canvas).findByRole('button', { name: 'Remove CSS410-04N' }),
    ).toBeInTheDocument()
    expect(store.read().section_ids).toEqual(['CSS410-04N'])
    await user.click(within(canvas).getByRole('button', { name: 'Remove CSS410-04N' }))
    expect(await within(canvas).findByText('No sections selected yet')).toBeInTheDocument()
    await waitFor(() =>
      expect(within(canvas).getByRole('button', { name: 'Choose sections' })).toHaveFocus(),
    )
  })
  it('replaces a course kind explicitly and preserves choices across reload', async () => {
    const user = userEvent.setup()
    setupSavedDraft()
    const view = await renderPage('sdu_platform')
    await screen.findByRole('button', { name: 'Saved SDU plan' })
    await askForLiveSections(user)
    await user.click(screen.getByRole('button', { name: 'Add CSS410-03N to draft' }))
    await user.click(
      await within(screen.getByRole('region', { name: 'CSS410 sections' })).findByRole('button', {
        name: 'Replace CSS410-03N',
      }),
    )
    expect(await screen.findByRole('button', { name: 'Remove CSS410-04N' })).toBeInTheDocument()
    expect(updateAssistantDraft.mock.calls[1]?.[0].body.section_ids).toEqual(['CSS410-04N'])
    view.unmount()
    await renderPage('sdu_platform')
    await user.click(await screen.findByRole('button', { name: 'Edit saved plan' }))
    expect(await screen.findByRole('button', { name: 'Remove CSS410-04N' })).toBeInTheDocument()
    expect(await screen.findByRole('region', { name: 'CSS410 sections' })).toBeInTheDocument()
    expect(screen.getByText('Show sections for CSS410')).toBeInTheDocument()
    expect(chatWithAssistant).toHaveBeenCalledTimes(1)
  })
  it('submits the preview revision when the cached draft advances before Apply', async () => {
    const user = userEvent.setup()
    const store = setupSavedDraft()
    const view = await renderPage('sdu_platform')
    await screen.findByRole('button', { name: 'Saved SDU plan' })
    await askForLiveSections(user)
    await user.click(screen.getByRole('button', { name: 'Add CSS410-03N to draft' }))
    const canvas = screen.getByRole('region', { name: 'Semester schedule' })
    await within(canvas).findByRole('button', { name: 'Remove CSS410-03N' })
    await user.click(within(canvas).getByRole('button', { name: 'Build alternatives' }))
    const apply = await within(canvas).findByRole('button', { name: 'Apply variant 1' })
    const previewRevision = store.read().revision

    // The loaded draft can advance before React replaces the old preview's click handler.
    store.read().revision += 1
    const cached = view.queryClient.getQueryData<AssistantDraftRead>([
      'assistant-draft',
      '1',
      'draft-a',
    ])
    assert(cached)
    cached.revision = store.read().revision
    updateAssistantDraft.mockImplementation(async ({ body }: { body: { revision: number } }) =>
      body.revision !== store.read().revision
        ? {
            error: { error: { code: 'conflict', message: 'Draft changed', details: {} } },
            response: { ok: false, status: 409 },
          }
        : { data: store.read(), response: { ok: true, status: 200 } },
    )

    await user.click(apply)
    await within(canvas).findByRole('button', { name: 'Reload saved draft' })
    expect(updateAssistantDraft.mock.calls.at(-1)?.[0].body.revision).toBe(previewRevision)
    expect(store.read().section_ids).toEqual(['CSS410-03N'])
    expect(store.read().revision).toBe(previewRevision + 1)
  })
  it('sends a canvas note through contextual chat and never auto-applies the response', async () => {
    const user = userEvent.setup()
    const store = setupSavedDraft()
    await renderPage('sdu_platform')
    await screen.findByRole('button', { name: 'Saved SDU plan' })
    await askForLiveSections(user)
    await user.click(screen.getByRole('button', { name: 'Add CSS410-03N to draft' }))
    await screen.findByRole('button', { name: 'Remove CSS410-03N' })
    chatWithAssistant.mockResolvedValueOnce({
      data: {
        intent: 'build_timetable',
        status: 'ok',
        reply: 'Here is an option.',
        preferences: { required_free_days: ['friday'] },
        timetables: {
          found: true,
          combinations_examined: 1,
          timetables: [{ sections: [LIVE_OTHER], score: 1 }],
        },
      },
    })
    if (screen.queryByRole('button', { name: 'Edit saved plan' }))
      await user.click(screen.getByRole('button', { name: 'Edit saved plan' }))
    const note = screen.getByRole('textbox', { name: 'Your comment on this draft' })
    await user.type(note, 'Keep Friday free')
    await user.click(screen.getByRole('button', { name: 'Send to assistant' }))
    expect(await screen.findByText('Here is an option.')).toBeInTheDocument()
    expect(chatWithAssistant.mock.calls.at(-1)?.[0]).toEqual({
      body: {
        message: 'Keep Friday free',
        request_id: expect.any(String),
        revision: expect.any(Number),
      },
    })
    expect(note).toHaveValue('')
    expect(updateAssistantDraft).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Apply variant 1' })).toBeInTheDocument()
    expect(store.read().section_ids).toEqual(['CSS410-03N'])
  })
  it('keeps saved choices on stale revision rejection and reloads without overwriting', async () => {
    const user = userEvent.setup()
    setupSavedDraft()
    await renderPage('sdu_platform')
    await screen.findByRole('button', { name: 'Saved SDU plan' })
    await askForLiveSections(user)
    updateAssistantDraft.mockResolvedValueOnce({
      error: { error: { code: 'draft_revision_conflict', message: 'Draft changed' } },
      response: { ok: false, status: 409 },
    })
    await user.click(screen.getByRole('button', { name: 'Add CSS410-03N to draft' }))
    const reload = await screen.findByRole('button', { name: 'Reload saved draft' })
    expect(screen.getByText('No sections selected yet')).toBeInTheDocument()
    await user.click(reload)
    expect(updateAssistantDraft).toHaveBeenCalledTimes(1)
    expect(getAssistantDraft.mock.calls.length).toBeGreaterThanOrEqual(2)
  })
})

it('preserves a new comment while an earlier assistant request finishes', async () => {
  const user = userEvent.setup()
  setupSavedDraft()
  await renderPage('sdu_platform')
  await screen.findByRole('button', { name: 'Saved SDU plan' })
  let finish: ((value: unknown) => void) | undefined
  chatWithAssistant.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  if (screen.queryByRole('button', { name: 'Edit saved plan' }))
    await user.click(screen.getByRole('button', { name: 'Edit saved plan' }))
  const note = screen.getByRole('textbox', { name: 'Your comment on this draft' })
  await user.type(note, 'Free Friday')
  await user.click(screen.getByRole('button', { name: 'Send to assistant' }))
  await user.clear(note)
  await user.type(note, 'Prefer morning now')
  finish?.({
    data: { intent: 'build_timetable', status: 'ok', reply: 'Earlier request completed.' },
  })
  await screen.findByText('Earlier request completed.')
  expect(note).toHaveValue('Prefer morning now')
  expect(
    screen.getByText('Comment changes are not saved. Save comment to keep them after reload.'),
  ).toBeInTheDocument()
})

it('offers Rename and Delete for each saved chat and keeps the plan after deletion', async () => {
  const user = userEvent.setup()
  setupSavedDraft()
  await renderPage('sdu_platform')
  await screen.findByRole('button', { name: 'Saved SDU plan' })
  await askForLiveSections(user)
  expect(screen.queryByRole('button', { name: 'Delete chat history' })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Deleted chats' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'More options for Saved SDU plan' }))
  await user.click(screen.getByRole('menuitem', { name: 'Rename' }))
  const name = screen.getByRole('textbox', { name: 'Rename Saved SDU plan' })
  await user.clear(name)
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Use 1 to 100 characters')
  await user.type(name, 'My plan')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'My plan' })).toBeInTheDocument())
  expect(updateAssistantConversation).toHaveBeenCalledWith({
    path: { conversation_id: 'chat-draft-a' },
    body: { title: 'My plan', revision: 3 },
  })
  await user.click(screen.getByRole('button', { name: 'More options for My plan' }))
  await user.click(screen.getByRole('menuitem', { name: 'Delete' }))
  await waitFor(() =>
    expect(screen.queryByRole('region', { name: 'CSS410 sections' })).not.toBeInTheDocument(),
  )
  expect(deleteAssistantConversation).toHaveBeenCalledWith({
    path: { conversation_id: 'chat-draft-a' },
  })
  expect(screen.getByRole('textbox', { name: 'Your comment on this draft' })).toHaveValue('')
  expect(screen.getByText(/No chat selected/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  expect(savedConversations.has('chat-draft-a')).toBe(false)
  expect(archivedConversations.get('chat-draft-a')?.turns.length).toBeGreaterThan(0)
  createAssistantConversation.mockResolvedValueOnce({
    error: { error: { code: 'unavailable', message: 'Try again' } },
    response: { ok: false, status: 503 },
  })
  await user.click(screen.getByRole('button', { name: 'Start chat for this plan' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not start a chat for this plan')
  await user.click(screen.getByRole('button', { name: 'Start chat for this plan' }))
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
  await user.click(screen.getByRole('button', { name: 'More options for Saved SDU plan' }))
  await user.click(screen.getByRole('menuitem', { name: 'Delete' }))
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Saved SDU plan' })).not.toBeInTheDocument(),
  )
  page.unmount()
  await renderPage('sdu_platform', undefined, '/?chat=new&draft=draft-a')
  expect(screen.queryByRole('region', { name: 'Deleted chats' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  expect(
    await screen.findByRole('button', { name: 'Start chat for this plan' }),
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
  await user.click(screen.getByRole('button', { name: 'More options for Other plan' }))
  await user.click(screen.getByRole('menuitem', { name: 'Delete' }))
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
      within(screen.getByLabelText('Chat history and profile')).getByRole('button', {
        name: 'New chat',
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
  await user.click(screen.getByRole('button', { name: 'More options for Saved SDU plan' }))
  await user.click(screen.getByRole('menuitem', { name: 'Rename' }))
  const name = screen.getByRole('textbox', { name: 'Rename Saved SDU plan' })
  await user.clear(name)
  await user.type(name, 'New title')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('latest version is loaded')
  await user.click(screen.getByRole('button', { name: 'Save' }))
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
    within(screen.getByLabelText('Chat history and profile')).getByRole('button', {
      name: 'New chat',
    }),
  )
  const first = screen.getByRole('button', { name: 'Fall semester plan' })
  await user.click(screen.getByRole('button', { name: 'More options for Fall semester plan' }))
  await user.click(screen.getByRole('menuitem', { name: 'Rename' }))
  await user.clear(screen.getByRole('textbox', { name: 'Rename Fall semester plan' }))
  await user.type(
    screen.getByRole('textbox', { name: 'Rename Fall semester plan' }),
    'Earlier plan',
  )
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(screen.getByRole('button', { name: 'Earlier plan' })).toBeInTheDocument()
  expect(first).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'More options for Earlier plan' }))
  await user.click(screen.getByRole('menuitem', { name: 'Delete' }))
  expect(screen.queryByRole('button', { name: 'Earlier plan' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Semester plan 2' })).toBeInTheDocument()
})

it('replaces the last mock chat with a clean active chat', async () => {
  const user = userEvent.setup()
  await renderPage()
  await user.type(screen.getByPlaceholderText('Ask BYTAN…'), 'Old message')
  await user.click(screen.getByRole('button', { name: 'Send message' }))
  expect(screen.getByText('Old message')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'More options for Fall semester plan' }))
  await user.click(screen.getByRole('menuitem', { name: 'Delete' }))
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Semester plan 2' })).toHaveAttribute(
      'aria-current',
      'page',
    ),
  )
  expect(screen.queryByText('Old message')).not.toBeInTheDocument()
  expect(screen.getByPlaceholderText('Ask BYTAN…')).toHaveValue('')
})

it('isolates saved canvas and chat messages when the account changes', async () => {
  const user = userEvent.setup()
  setupSavedDraft()
  const view = await renderPage('sdu_platform')
  await screen.findByRole('button', { name: 'Saved SDU plan' })
  await askForLiveSections(user)
  await user.click(screen.getByRole('button', { name: 'Add CSS410-03N to draft' }))
  await screen.findByRole('button', { name: 'Remove CSS410-03N' })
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
  await screen.findByText('Could not load or update chat history.')
  expect(screen.queryByRole('button', { name: 'Remove CSS410-03N' })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'CSS410 sections' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Semester schedule/ }))
  expect(
    screen.queryByRole('textbox', { name: 'Your comment on this draft' }),
  ).not.toBeInTheDocument()
})

it('keeps a rejected variant and the original draft available for retry', async () => {
  const user = userEvent.setup()
  const store = setupSavedDraft()
  await renderPage('sdu_platform')
  await screen.findByRole('button', { name: 'Saved SDU plan' })
  await askForLiveSections(user)
  await user.click(screen.getByRole('button', { name: 'Add CSS410-03N to draft' }))
  await screen.findByRole('button', { name: 'Remove CSS410-03N' })
  await user.click(screen.getByRole('button', { name: 'Build alternatives' }))
  await screen.findByRole('button', { name: 'Apply variant 1' })
  updateAssistantDraft.mockResolvedValueOnce({
    error: { error: { code: 'temporarily_unavailable', message: 'Could not save this variant' } },
    response: { ok: false, status: 503 },
  })
  await user.click(screen.getByRole('button', { name: 'Apply variant 1' }))
  await screen.findByText('Could not save this variant')
  expect(store.read().section_ids).toEqual(['CSS410-03N'])
  expect(screen.getByRole('button', { name: 'Apply variant 1' })).toBeEnabled()
  await user.click(screen.getByRole('button', { name: 'Retry draft operation' }))
  expect(await screen.findByRole('button', { name: 'Remove CSS410-04N' })).toBeInTheDocument()
})

it('retains an unsent canvas note when the assistant fails', async () => {
  const user = userEvent.setup()
  setupSavedDraft()
  await renderPage('sdu_platform')
  await screen.findByRole('button', { name: 'Saved SDU plan' })
  chatWithAssistant.mockRejectedValueOnce(new Error('Provider unavailable'))
  if (screen.queryByRole('button', { name: 'Edit saved plan' }))
    await user.click(screen.getByRole('button', { name: 'Edit saved plan' }))
  const note = screen.getByRole('textbox', { name: 'Your comment on this draft' })
  await user.type(note, 'Keep Friday free')
  await user.click(screen.getByRole('button', { name: 'Send to assistant' }))
  expect(await screen.findByText('Provider unavailable')).toBeInTheDocument()
  expect(note).toHaveValue('Keep Friday free')
  expect(updateAssistantDraft).not.toHaveBeenCalled()
})

it('retains the originating answer when the first selection creates a durable draft', async () => {
  const user = userEvent.setup()
  const store = setupSavedDraft()
  listAssistantDrafts.mockResolvedValue({
    data: { items: [] },
    response: { ok: true, status: 200 },
  })
  createAssistantDraft.mockImplementation(async () => ({
    data: store.read(),
    response: { ok: true, status: 200 },
  }))
  await renderPage('sdu_platform')
  await screen.findByRole('button', { name: 'Edit saved plan' })
  await askForLiveSections(user)
  await user.click(screen.getByRole('button', { name: 'Add CSS410-03N to draft' }))
  expect(await screen.findByRole('button', { name: 'Remove CSS410-03N' })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'CSS410 sections' })).toBeInTheDocument()
  expect(createAssistantDraft).toHaveBeenCalledTimes(1)
})

it('restores the saved comment and selections when switching live chats', async () => {
  const user = userEvent.setup()
  const store = setupSavedDraft()
  await renderPage('sdu_platform')
  await screen.findByRole('button', { name: 'Saved SDU plan' })
  await askForLiveSections(user)
  await user.click(screen.getByRole('button', { name: 'Add CSS410-03N to draft' }))
  await screen.findByRole('button', { name: 'Remove CSS410-03N' })
  await user.type(
    screen.getByRole('textbox', { name: 'Your comment on this draft' }),
    'Prefer morning',
  )
  await user.click(screen.getByRole('button', { name: 'Save comment' }))
  const next = {
    ...store.read(),
    id: 'draft-b',
    title: 'Another live plan',
    note: '',
    section_ids: [],
    sections: [],
    course_codes: [],
  }
  createAssistantDraft.mockResolvedValue({ data: next, response: { ok: true, status: 200 } })
  listAssistantDrafts.mockImplementation(async () => ({
    data: { items: [store.read(), next] },
    response: { ok: true, status: 200 },
  }))
  getAssistantDraft.mockImplementation(async ({ path }: { path: { draft_id: string } }) => ({
    data: path.draft_id === 'draft-b' ? next : store.read(),
    response: { ok: true, status: 200 },
  }))
  await user.click(
    within(screen.getByLabelText('Chat history and profile')).getByRole('button', {
      name: 'New chat',
    }),
  )
  await screen.findByRole('button', { name: 'Another live plan' })
  await user.click(screen.getByRole('button', { name: /Semester schedule/ }))
  expect(
    screen.queryByRole('textbox', { name: 'Your comment on this draft' }),
  ).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Remove CSS410-03N' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Saved SDU plan' }))
  await user.click(await screen.findByRole('button', { name: 'Edit saved plan' }))
  expect(await screen.findByRole('button', { name: 'Remove CSS410-03N' })).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Your comment on this draft' })).toHaveValue(
    'Prefer morning',
  )
})

it('retries New chat with its already-created plan and preserves the current chat until success', async () => {
  const user = userEvent.setup()
  const store = setupSavedDraft()
  await renderPage('sdu_platform')
  await askForLiveSections(user)
  const sidebar = screen.getByLabelText('Chat history and profile')
  const composer = screen.getByPlaceholderText('Ask BYTAN…')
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
  await user.click(within(sidebar).getByRole('button', { name: 'New chat' }))
  await screen.findByRole('button', { name: 'Retry new chat' })
  expect(within(sidebar).getByRole('button', { name: 'Saved SDU plan' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  expect(screen.getByRole('region', { name: 'CSS410 sections' })).toBeInTheDocument()
  expect(composer).toHaveValue('Unsent message')
  expect(createAssistantDraft).toHaveBeenCalledTimes(1)
  chatWithAssistant.mockResolvedValueOnce({
    data: { intent: 'unsupported', status: 'ok', reply: 'Old chat still works.' },
    response: { ok: true, status: 200 },
  })
  await user.click(screen.getByRole('button', { name: 'Send message' }))
  expect(await screen.findByText('Old chat still works.')).toBeInTheDocument()
  expect(composer).toHaveValue('')
  await user.click(screen.getByRole('button', { name: 'Retry new chat' }))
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
  expect(screen.queryByRole('region', { name: 'CSS410 sections' })).not.toBeInTheDocument()
  expect(composer).toHaveValue('')
  await user.click(within(sidebar).getByRole('button', { name: 'Saved SDU plan' }))
  expect(await screen.findByRole('region', { name: 'CSS410 sections' })).toBeInTheDocument()
})

it('invalidates a built preview after an external preference revision change', async () => {
  const user = userEvent.setup()
  const store = setupSavedDraft()
  const view = await renderPage('sdu_platform')
  await screen.findByRole('button', { name: 'Saved SDU plan' })
  await askForLiveSections(user)
  await user.click(screen.getByRole('button', { name: 'Add CSS410-03N to draft' }))
  await screen.findByRole('button', { name: 'Remove CSS410-03N' })
  await user.click(screen.getByRole('button', { name: 'Build alternatives' }))
  await screen.findByRole('button', { name: 'Apply variant 1' })
  act(() =>
    view.queryClient.setQueryData(['assistant-draft', '1', 'draft-a'], {
      ...store.read(),
      revision: store.read().revision + 1,
      preferences: { required_free_days: ['friday'] },
    }),
  )
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Apply variant 1' })).not.toBeInTheDocument(),
  )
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
  it('starts once in StrictMode, asks questions, previews in canvas, applies explicitly and resumes after reload', async () => {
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
    const canvas = screen.getByRole('region', { name: 'Semester schedule' })
    expect(await within(canvas).findByRole('button', { name: 'Apply variant 1' })).toBeEnabled()
    expect(
      within(canvas).getByText('Preview · Apply a variant to save it in BYTAN'),
    ).toBeInTheDocument()
    expect(within(canvas).getByRole('region', { name: 'Weekly meeting grid' })).toBeInTheDocument()
    expect(within(canvas).getByRole('button', { name: 'Таблица' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(store.read().section_ids).toEqual([])
    expect(updateAssistantDraft).not.toHaveBeenCalled()
    await user.click(within(canvas).getByRole('button', { name: 'Apply variant 1' }))
    await user.click(await within(canvas).findByRole('button', { name: 'Edit saved plan' }))
    await within(canvas).findByRole('button', { name: 'Remove CSS410-03N' })
    expect(store.read().section_ids).toEqual(['CSS410-03N'])
    expect(store.read().preferences).toEqual({ earliest_start: '10:00:00' })
    const savedSchedule = within(canvas).getByRole('region', { name: 'Сохранённое расписание' })
    expect(
      within(savedSchedule).getByRole('region', { name: 'Weekly meeting grid' }),
    ).toBeInTheDocument()
    expect(within(canvas).queryByRole('button', { name: 'Variant 1' })).not.toBeInTheDocument()
    view.unmount()
  })
  it('retries navigation with its saved action instead of sending an empty freeform message', async () => {
    stubViewport(1440)
    const user = userEvent.setup()
    setupSavedDraft()
    chatWithAssistant
      .mockRejectedValueOnce(new Error('Navigation unavailable'))
      .mockResolvedValue({ data: guidedResponse('courses') })
    await renderPage('sdu_platform')
    await user.click(await screen.findByRole('button', { name: 'Edit saved plan' }))
    await user.click(screen.getByRole('button', { name: 'Изменить курсы' }))
    await screen.findByText('Navigation unavailable')
    await user.click(screen.getByRole('button', { name: 'Retry saved message' }))
    await screen.findByRole('checkbox', { name: /CSS410 — Algorithms/ })
    expect(chatWithAssistant.mock.calls.at(-1)?.[0].body.action).toBe('change_courses')
    expect(chatWithAssistant.mock.calls[0]?.[0].body.request_id).toBe(
      chatWithAssistant.mock.calls[1]?.[0].body.request_id,
    )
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
    await user.type(
      screen.getByPlaceholderText('Ask BYTAN…'),
      'Собери расписание со свободной пятницей',
    )
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    await screen.findByRole('radio', { name: 'Обязательно' })
  }

  it.each([
    { language: 'en', continueLabel: 'Continue', buildLabel: 'Build schedule', backLabel: 'Back' },
    { language: 'kk', continueLabel: 'Жалғастыру', buildLabel: 'Кесте құру', backLabel: 'Артқа' },
  ] as const)(
    'restores and answers a $language clarification using its response language without guided flow',
    async ({ language, continueLabel, buildLabel, backLabel }) => {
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
      expect(within(dock).getByRole('button', { name: continueLabel })).toBeDisabled()
      expect(within(dock).queryByRole('button', { name: buildLabel })).not.toBeInTheDocument()
      expect(within(dock).queryByRole('button', { name: backLabel })).not.toBeInTheDocument()
      expect(within(dock).queryByRole('button', { name: 'Продолжить' })).not.toBeInTheDocument()
      await user.click(within(dock).getByRole('radio', { name: 'Обязательно' }))
      view.unmount()
      view = await renderPage('sdu_platform')

      expect(await screen.findByRole('radio', { name: 'Обязательно' })).toBeChecked()
      await user.click(within(composerDock()).getByRole('button', { name: continueLabel }))
      const canvas = screen.getByRole('region', { name: 'Semester schedule' })
      await within(canvas).findByRole('button', { name: 'Apply variant 1' })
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
      within(screen.getByRole('region', { name: 'Registration assistant' })).queryByRole(
        'heading',
        {
          name: 'Draft preferences',
        },
      ),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Ask BYTAN' })).toHaveAttribute(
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

    const canvas = screen.getByRole('region', { name: 'Semester schedule' })
    expect(await within(canvas).findByRole('button', { name: 'Apply variant 1' })).toBeEnabled()
    expect(
      within(canvas).getByText('Preview · Apply a variant to save it in BYTAN'),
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
    await user.type(screen.getByPlaceholderText('Ask BYTAN…'), 'Пятница обязательно свободная')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    const canvas = screen.getByRole('region', { name: 'Semester schedule' })
    await within(canvas).findByRole('button', { name: 'Apply variant 1' })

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
    await user.type(screen.getByPlaceholderText('Ask BYTAN…'), 'Отмени запрос')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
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
    await user.type(screen.getByPlaceholderText('Ask BYTAN…'), 'Keep Friday free')
    await user.click(screen.getByRole('radio', { name: /Собрать расписание/ }))
    const toggle = screen.getByRole('button', { name: 'Инструменты' })
    const restoreFocus = vi.spyOn(toggle, 'focus')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const tools = screen.getByRole('group', { name: 'Инструменты регистрации' })
    expect(within(tools).getAllByRole('button')).toHaveLength(5)
    await user.keyboard('{Shift>}{Tab}{/Shift}')
    expect(within(tools).getByRole('button', { name: 'Проверить сохранённый план' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(toggle).toHaveFocus()
    expect(restoreFocus).toHaveBeenLastCalledWith({ preventScroll: true })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('group', { name: 'Инструменты регистрации' })).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Собрать расписание/ })).toBeChecked()
    expect(screen.getByPlaceholderText('Ask BYTAN…')).toHaveValue('Keep Friday free')
    expect(chatWithAssistant).not.toHaveBeenCalled()
  })

  it.each([
    ['Каталог курсов', 'list_courses'],
    ['Найти секции', 'list_sections'],
    ['Проверить пререквизиты', 'check_eligibility'],
    ['Собрать расписание', 'build_timetable'],
    ['Проверить сохранённый план', 'check_draft'],
  ] as const)(
    'runs %s as its typed action and restores it in saved history',
    async (label, tool) => {
      const user = userEvent.setup()
      setupSavedDraft()
      chatWithAssistant.mockResolvedValue({ data: toolResult })
      let view = await renderPage('sdu_platform')
      const composer = screen.getByPlaceholderText('Ask BYTAN…')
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
      expect(within(activity).getByText('Проверка сохранённого плана')).toBeInTheDocument()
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
    await user.click(screen.getByRole('button', { name: 'Проверить сохранённый план' }))
    await waitFor(() => expect(chatWithAssistant).toHaveBeenCalledTimes(1))
    await user.click(toggle)
    const tools = screen.getByRole('group', { name: 'Инструменты регистрации' })
    for (const button of within(tools).getAllByRole('button')) expect(button).toBeDisabled()
    expect(
      screen.getByText('Дождитесь завершения текущей операции, чтобы запустить инструмент.'),
    ).toBeInTheDocument()
    await user.click(within(tools).getByRole('button', { name: 'Каталог курсов' }))
    expect(chatWithAssistant).toHaveBeenCalledTimes(1)
    await act(async () => finish?.({ data: toolResult }))
    await screen.findAllByText(toolResult.reply)
    await waitFor(() =>
      expect(within(tools).getByRole('button', { name: 'Каталог курсов' })).toBeEnabled(),
    )
  })

  it.each(['Retry', 'Retry saved message'])(
    'preserves the exact tool and request identity using %s',
    async (retryLabel) => {
      const user = userEvent.setup()
      setupSavedDraft()
      chatWithAssistant
        .mockRejectedValueOnce(new Error('Temporary tool failure'))
        .mockResolvedValue({ data: toolResult })
      const view = await renderPage('sdu_platform')
      await user.click(screen.getByRole('button', { name: 'Инструменты' }))
      await user.click(screen.getByRole('button', { name: 'Проверить сохранённый план' }))
      await screen.findByText('Temporary tool failure')
      const failed = chatWithAssistant.mock.calls.at(-1)?.[0].body
      if (retryLabel === 'Retry saved message') {
        view.unmount()
        await renderPage('sdu_platform')
        expect(screen.getByText('Проверить сохранённый план', { exact: true })).toBeInTheDocument()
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
