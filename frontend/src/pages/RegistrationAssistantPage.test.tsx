import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '@/features/auth/AuthProvider'
import { RegistrationAssistantPage } from '@/pages/RegistrationAssistantPage'
import { ProtectedRoute } from '@/routes/ProtectedRoute'

const { getCurrentAccount, getStudentProfile, logout, chatWithAssistant } = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  getStudentProfile: vi.fn(),
  logout: vi.fn(),
  chatWithAssistant: vi.fn(),
}))

vi.mock('@/api/generated', () => ({
  getCurrentAccount,
  getStudentProfile,
  logout,
  chatWithAssistant,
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
async function renderPage(profileSource: 'bytan' | 'sdu_platform' = 'bytan') {
  getCurrentAccount.mockResolvedValue({
    data: {
      id: '1',
      email: 'student@sdu.edu.kz',
      created_at: '2026-01-01T00:00:00Z',
      profile_source: profileSource,
    },
    response: { ok: true, status: 200 },
  })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const view = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<ProtectedRoute />}>
              <Route path="/" element={<RegistrationAssistantPage />} />
              <Route path="/courses" element={<h1>Course catalog</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
  // `ProtectedRoute` renders the page only once the session check resolves.
  await screen.findByRole('button', { name: /Your account/ })
  return view
}

beforeEach(() => {
  // Preserve the prototype interaction tests while production hides this scripted tool.
  vi.stubEnv('VITE_ENABLE_MOCK_QUESTION_TOOL', 'true')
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
    expect(screen.getByText(/Welcome to BYTAN/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Database Systems/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument()

    const user = userEvent.setup()
    await user.type(screen.getByPlaceholderText('Ask BYTAN…'), 'What electives are left?')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    expect(screen.getByText('What electives are left?')).toBeInTheDocument()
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
          { id: 'INF302-01N', course_code: 'INF302', capacity: 30, enrolled: 10, free_seats: 20 },
          { id: 'INF302-02N', course_code: 'INF302', capacity: 0, enrolled: 0, free_seats: 0 },
        ],
        sections_fetched_at: { INF302: timestamp },
      },
    })
    await renderPage('sdu_platform')
    await user.type(screen.getByPlaceholderText('Ask BYTAN…'), 'Show quotas INF302')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    expect(await screen.findByText(/INF302-01N: 20 of 30 seats reported free/)).toHaveTextContent(
      `Fetched ${new Date(timestamp).toLocaleString()}`,
    )
    expect(screen.getByText(/INF302-02N: Seat data unavailable/)).toBeInTheDocument()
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

    expect(chatWithAssistant).toHaveBeenCalledWith({ body: { message: 'Can I take INF302?' } })
    expect(
      await screen.findByText('Eligibility was checked against your registration data.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Eligibility: Eligible')).toBeInTheDocument()
    expect(screen.getByText('Courses: INF302')).toBeInTheDocument()
    expect(screen.getByText('Sections: INF302-01')).toBeInTheDocument()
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
    const chatRow = screen.getByRole('button', { name: 'Fall semester plan' })
    expect(chatRow).toBeDisabled()
    expect(chatRow).toHaveAttribute('aria-describedby', 'chat-switching-note')

    resolveChat?.({
      data: { intent: 'list_courses', status: 'ok', reply: 'Here are your available courses.' },
      response: { ok: true, status: 200 },
    })
    expect(await screen.findByText('Here are your available courses.')).toBeInTheDocument()
    expect(chatRow).not.toBeDisabled()
  })

  it('does not present fixture courses or timetable claims for an SDU Platform account', async () => {
    await renderPage('sdu_platform')

    expect(
      screen.getByText(
        'Live chat can show courses in your SDU study data and their section records. Registration availability, schedule building and eligibility checks are limited.',
      ),
    ).toHaveTextContent(
      'Registration availability, schedule building and eligibility checks are limited.',
    )
    expect(
      screen.queryByText(/Database Systems|Software Engineering|Project Management/),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText(/Machine Learning|Data Visualization|Mobile Development/),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/I found|elective group|conflicts/)).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()

    expect(
      screen.getByText(/BYTAN draft · 0 selected sections · Not your saved SDU schedule/),
    ).toBeInTheDocument()
    expect(screen.getByText(/Live section selection is not connected yet/)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Your comment on this draft' })).toBeInTheDocument()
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

    expect(screen.getByText('What electives are left?')).toBeInTheDocument()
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

  it('keeps a live SDU draft comment in its chat and drops it on reload', async () => {
    const user = userEvent.setup()
    const view = await renderPage('sdu_platform')
    const note = () => screen.getByRole('textbox', { name: 'Your comment on this draft' })

    await user.type(note(), 'Prefer a free Friday')
    const sidebar = screen.getByLabelText('Chat history and profile')
    await user.click(within(sidebar).getByRole('button', { name: 'New chat' }))
    expect(note()).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'Fall semester plan' }))
    expect(note()).toHaveValue('Prefer a free Friday')

    view.unmount()
    await renderPage('sdu_platform')
    expect(note()).toHaveValue('')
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
