import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '@/features/auth/AuthProvider'
import { RegistrationAssistantPage } from '@/pages/RegistrationAssistantPage'
import { ProtectedRoute } from '@/routes/ProtectedRoute'

const { getCurrentAccount, getStudentProfile, logout } = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  getStudentProfile: vi.fn(),
  logout: vi.fn(),
}))

vi.mock('@/api/generated', () => ({ getCurrentAccount, getStudentProfile, logout }))

/**
 * The sidebar's account menu reads the session and its `Profile` item is a `<Link>`, so the page
 * needs a query client, the auth provider and a router in scope. In the app all three are above it,
 * and it mounts behind `ProtectedRoute` — which is also what opens the profile dialog over it.
 */
async function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const view = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/assistant']}>
          <Routes>
            <Route element={<ProtectedRoute />}>
              <Route path="/assistant" element={<RegistrationAssistantPage />} />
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
  getCurrentAccount.mockReset()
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

/**
 * A `matchMedia` that can be moved across the 1024px breakpoint mid-session — a tablet rotating,
 * or a window snapped to half the screen.
 *
 * Only the split-view query ever answers yes: the account menu's own 640px query keeps the branch
 * the rest of this file exercises, so a viewport change here moves one thing at a time. The
 * listeners are real, because `useMediaQuery` subscribes to them and a no-op pair would make every
 * width look static — which is how a question's unsubmitted ticks were lost on rotation without a
 * single test noticing.
 */
let splitViewport = false
const viewportListeners = new Set<() => void>()

function stubViewport(initial: boolean) {
  splitViewport = initial
  viewportListeners.clear()
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
    const splitQuery = query.includes('1024')
    return {
      get matches() {
        return splitQuery && splitViewport
      },
      media: query,
      onchange: null,
      addEventListener: (_: string, listener: () => void) => {
        if (splitQuery) viewportListeners.add(listener)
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

/** Cross the breakpoint, the way rotating a tablet does. */
function resizeAcrossBreakpoint(toSplitView: boolean) {
  act(() => {
    splitViewport = toSplitView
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
  it('walks the required -> elective flow to the completion message', async () => {
    const user = userEvent.setup()
    await renderPage()

    await answerRequired(user)
    expect(
      screen.getByText('Choose one course from the Data Science elective group.'),
    ).toBeInTheDocument()

    await answerElective(user)
    expect(screen.getByText(/Your semester is complete/)).toBeInTheDocument()
    // The canvas's plan follows the answers: every step done once both are in.
    const plan = screen.getByRole('list', { name: 'Registration plan' })
    expect(within(plan).getByText(/Review timetable/)).toHaveTextContent('Review timetable, done')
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
    expect(within(schedule).getByText('Live canvas · 4 selected sections')).toBeInTheDocument()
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
    expect(within(schedule).getByText('Live canvas · 1 selected sections')).toBeInTheDocument()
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
    expect(profile).toHaveAttribute('href', '/assistant?panel=profile')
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
    it('docks the open question at the composer instead of leaving it in the thread', async () => {
      await renderPage()

      const submit = screen.getByRole('button', { name: 'Submit' })
      expect(composerDock()).toContainElement(submit)
      expect(requiredTurn()).not.toContainElement(submit)
    })

    it('has no jump affordance — the question is already at the composer', async () => {
      await renderPage()

      expect(
        screen.queryByRole('button', { name: /One question is waiting/ }),
      ).not.toBeInTheDocument()
    })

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
        stubViewport(false)
        const user = userEvent.setup()
        await renderPage()

        await user.click(screen.getByRole('button', { name: 'Collapse schedule' }))
        await user.click(screen.getByRole('button', { name: /Semester schedule/ }))
        resizeAcrossBreakpoint(true)
        await user.click(screen.getByRole('button', { name: 'Hide schedule' }))
        resizeAcrossBreakpoint(false)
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
   * At 1024px and up the schedule canvas is beside the conversation, and the open question moves
   * into the thread. Both are markup decisions taken from `matchMedia`, so they only execute with
   * the 1024px query answering yes — which is what this block arranges.
   */
  describe('at 1024px and up', () => {
    let intersections: Array<(entries: IntersectionObserverEntry[]) => void> = []

    beforeEach(() => {
      stubViewport(true)

      // jsdom has no layout and so no `IntersectionObserver`. This one is driven by hand, which is
      // the only way a test can say "the question has scrolled out of the thread".
      intersections = []
      class IntersectionObserverStub {
        constructor(private readonly callback: (entries: IntersectionObserverEntry[]) => void) {
          intersections.push(callback)
        }
        observe() {}
        unobserve() {}
        disconnect() {
          intersections = intersections.filter((entry) => entry !== this.callback)
        }
        takeRecords(): IntersectionObserverEntry[] {
          return []
        }
      }
      vi.stubGlobal('IntersectionObserver', IntersectionObserverStub)
    })

    afterEach(() => {
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    })

    /** Report the observed question as (in)visible, the way a real observer would on a scroll. */
    function reportQuestionVisible(visible: boolean) {
      act(() => {
        for (const notify of [...intersections]) {
          notify([{ isIntersecting: visible } as IntersectionObserverEntry])
        }
      })
    }

    it('keeps the open question in the thread, under the message that asks it', async () => {
      const user = userEvent.setup()
      await renderPage()

      const submit = screen.getByRole('button', { name: 'Submit' })
      expect(requiredTurn()).toContainElement(submit)
      expect(composerDock()).not.toContainElement(submit)

      // The next question has to follow the same rule, in its own turn — asserting only the first
      // one would pass with the elective question left docked.
      await answerRequired(user)

      const next = screen.getByRole('button', { name: 'Submit' })
      expect(electiveTurn()).toContainElement(next)
      expect(requiredTurn()).not.toContainElement(next)
      expect(composerDock()).not.toContainElement(next)
    })

    /**
     * A tablet rotating, or a window snapped to half the screen, moves the open question between
     * the thread and the composer dock — two different subtrees, so React unmounts one card and
     * mounts another. Anything the student had ticked but not yet submitted has to survive that,
     * or the layout quietly throws away their decision.
     */
    it('keeps unsubmitted ticks when the viewport crosses the breakpoint, both ways', async () => {
      const user = userEvent.setup()
      await renderPage()

      await user.click(screen.getByRole('checkbox', { name: /Database Systems/ }))
      await user.click(screen.getByRole('checkbox', { name: /Software Engineering/ }))
      await user.type(screen.getByLabelText('Your own answer'), 'evening sections if possible')

      resizeAcrossBreakpoint(false)

      // The question is docked at the composer now, and it is still the student's answer.
      expect(composerDock()).toContainElement(screen.getByRole('button', { name: 'Submit' }))
      expect(screen.getByRole('checkbox', { name: /Database Systems/ })).toBeChecked()
      expect(screen.getByRole('checkbox', { name: /Software Engineering/ })).toBeChecked()
      expect(screen.getByRole('checkbox', { name: /Project Management/ })).not.toBeChecked()
      expect(screen.getByLabelText('Your own answer')).toHaveValue('evening sections if possible')

      // And back, without the ticks made on the way changing anything either.
      await user.click(screen.getByRole('checkbox', { name: /Project Management/ }))
      resizeAcrossBreakpoint(true)

      expect(requiredTurn()).toContainElement(screen.getByRole('button', { name: 'Submit' }))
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
      expect(within(schedule).getByText('Live canvas · 3 selected sections')).toBeInTheDocument()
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

    it('offers the jump affordance only once the question has scrolled out of the thread', async () => {
      const user = userEvent.setup()
      await renderPage()

      const name = /One question is waiting/
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()

      reportQuestionVisible(false)
      const jump = screen.getByRole('button', { name })
      // A way back to the question, not a second copy of it.
      expect(
        screen.getAllByText('Which sections do you want for your required courses?'),
      ).toHaveLength(1)

      await user.click(jump)
      // Focus lands on the question itself, so the keyboard follows the scroll.
      expect(document.activeElement).toContainElement(
        screen.getByRole('button', { name: 'Submit' }),
      )

      reportQuestionVisible(true)
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    })

    it('retires the jump affordance with the question it points at', async () => {
      const user = userEvent.setup()
      await renderPage()

      reportQuestionVisible(false)
      expect(screen.getByRole('button', { name: /One question is waiting/ })).toBeInTheDocument()

      await answerRequired(user)

      // The next question has just been rendered where the student is reading, so it starts in
      // view — the affordance must not carry over from the question before it.
      expect(
        screen.getByText('Choose one course from the Data Science elective group.'),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /One question is waiting/ }),
      ).not.toBeInTheDocument()

      await answerElective(user)

      // Nothing is open any more, so there is nothing to jump to.
      expect(
        screen.queryByRole('button', { name: /One question is waiting/ }),
      ).not.toBeInTheDocument()
    })

    it('hands focus back to the question when a scroll retires the affordance', async () => {
      await renderPage()

      reportQuestionVisible(false)
      const jump = screen.getByRole('button', { name: /One question is waiting/ })
      jump.focus()
      expect(jump).toHaveFocus()

      // A wheel or trackpad scroll brings the question back with no click of its own. The
      // affordance goes — and a keyboard user's focus must not go to <body> with it.
      reportQuestionVisible(true)

      expect(
        screen.queryByRole('button', { name: /One question is waiting/ }),
      ).not.toBeInTheDocument()
      expect(document.body).not.toHaveFocus()
      expect(document.activeElement).toContainElement(
        screen.getByRole('button', { name: 'Submit' }),
      )
    })
  })
})
