import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type AnimationEvent,
  type CSSProperties,
  type ComponentProps,
} from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  CalendarDays,
  CheckCircle2,
  Circle,
  Maximize2,
  MessageCircleQuestion,
  Plus,
  Send,
  UserRound,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  MessageSquare,
} from 'lucide-react'

import { AccountMenu } from '@/components/AccountMenu'
import { BrandMark } from '@/components/ui/BrandMark'
import { ResizeHandle } from '@/components/ui/ResizeHandle'
import { useAuth } from '@/features/auth/useAuth'
import { useLogout } from '@/features/auth/useLogout'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useStoredSize } from '@/hooks/useStoredSize'
import { cn } from '@/lib/cn'
import { LOGIN_PATH } from '@/routes/paths'
import {
  QuestionCard,
  type QuestionAnswer,
  type QuestionDraft,
  type QuestionOption,
} from '@/components/ui/QuestionCard'
import '@/styles/workspace.css'
import './RegistrationAssistantPage.css'

type Section = {
  id: string
  course: string
  code: string
  teacher: string
  day: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri'
  start: number
  end: number
  kind: 'required' | 'elective'
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as const
const HOURS = [9, 10, 11, 12, 13, 14, 15, 16]

const SECTIONS: Section[] = [
  {
    id: 'db-a',
    course: 'Database Systems',
    code: 'INF321',
    teacher: 'A. Nurpeisov',
    day: 'Mon',
    start: 10,
    end: 12,
    kind: 'required',
  },
  {
    id: 'se-b',
    course: 'Software Engineering',
    code: 'INF322',
    teacher: 'M. Sarsenov',
    day: 'Wed',
    start: 13,
    end: 15,
    kind: 'required',
  },
  {
    id: 'pm-a',
    course: 'Project Management',
    code: 'INF451',
    teacher: 'D. Kassenova',
    day: 'Thu',
    start: 11,
    end: 13,
    kind: 'required',
  },
  {
    id: 'ml-a',
    course: 'Machine Learning',
    code: 'INF431',
    teacher: 'B. Omirzak',
    day: 'Tue',
    start: 14,
    end: 16,
    kind: 'elective',
  },
  {
    id: 'viz-a',
    course: 'Data Visualization',
    code: 'INF432',
    teacher: 'S. Abdrakhman',
    day: 'Fri',
    start: 10,
    end: 12,
    kind: 'elective',
  },
  {
    id: 'mobile-a',
    course: 'Mobile Development',
    code: 'INF433',
    teacher: 'R. Tolegen',
    day: 'Fri',
    start: 14,
    end: 16,
    kind: 'elective',
  },
]

/**
 * Whether the viewport can hold the conversation and the schedule at the same time.
 *
 * Read once, to pick a sensible starting pane. It is not kept in sync on resize on purpose: the
 * CSS handles every width already, and re-deciding mid-session would yank a pane out from under a
 * student who had just opened it.
 */
function isSplitViewport() {
  return typeof window === 'undefined' || window.innerWidth >= 1024
}

const requiredSections = SECTIONS.filter((section) => section.kind === 'required')
const electiveSections = SECTIONS.filter((section) => section.kind === 'elective')

/**
 * A section as one answerable option.
 *
 * The description line is the whole grounding: code, day, time and teacher come from the section
 * record, so the student is choosing between facts rather than between labels the assistant wrote.
 */
function toOption(section: Section, disabledReason?: string): QuestionOption {
  return {
    id: section.id,
    title: section.course,
    description: `${section.code} · ${section.day} ${section.start}:00–${section.end}:00 · ${section.teacher}`,
    disabledReason,
  }
}

/**
 * What the rest of the desktop row needs besides the rail: the 12px gap, the conversation's 340px
 * floor, the schedule's 360px floor and the conversation island's 2px of border. Mirrored by the
 * `714px` in RegistrationAssistantPage.css.
 */
const RAIL_BUDGET_PX = 12 + 340 + 360 + 2

/** The two questions this conversation asks, as keys for the drafts the page holds. */
type QuestionKey = 'required' | 'elective'
/** Answers in progress, per question. Chat-scoped, like the answers and the messages. */
type QuestionDrafts = Partial<Record<QuestionKey, QuestionDraft>>

/** A question nobody has touched yet starts from whatever that group already has committed. */
function seededDraft(committed: string[]): QuestionDraft {
  return { selected: committed, other: '' }
}

export function RegistrationAssistantPage() {
  // The sidebar's account menu needs the identity to show and a way out. Same contract as
  // `AppLayout`: the mutation lives in `useLogout`, the navigation on settle lives here.
  const { account } = useAuth()
  const navigate = useNavigate()
  const logoutMutation = useLogout()
  const [selected, setSelected] = useState<string[]>([])
  // Which assistant questions have been answered, and with what. A question stays open until the
  // student submits it, so the timetable only ever reflects a decision they actually confirmed.
  const [requiredAnswer, setRequiredAnswer] = useState<QuestionAnswer>()
  const [electiveAnswer, setElectiveAnswer] = useState<QuestionAnswer>()
  // Freeform composer messages the student typed, echoed back so Send visibly does something —
  // the assistant reply stays canned (there is no backend yet), but the student's own words must
  // still show up in the thread. Chat-scoped, same as the sections and question answers above.
  const [composerMessages, setComposerMessages] = useState<string[]>([])
  /**
   * What the student has ticked and typed into the open question but not yet submitted.
   *
   * Held here rather than inside the card, because the card is not always the same card: crossing
   * 1024px moves it between the thread and the composer dock — two different subtrees — and React
   * remounts it on the way. A rotated tablet must not throw away a half-made decision.
   *
   * Cleared when the question is answered or skipped, so reopening one starts from what was
   * actually committed rather than from a draft the student abandoned — and carried per chat, like
   * every other piece of conversation state below: a draft left in one chat must never be offered
   * as the answer to another chat's question, whose committed sections it would then replace.
   */
  const [drafts, setDrafts] = useState<QuestionDrafts>({})
  const [lastAnnouncement, setLastAnnouncement] = useState('')
  const composerFormRef = useRef<HTMLFormElement>(null)
  // Below 1024px only one pane fits, and the conversation is the one that must be there: it holds
  // the composer and the open question. The schedule is then opened on demand.
  const [canvasOpen, setCanvasOpen] = useState(isSplitViewport)
  const [canvasExpanded, setCanvasExpanded] = useState(false)
  // The pane whose arrival animation is running, below 1024px where one replaces the other. It
  // carries the class and nothing else; `showPane` moves focus itself.
  const [arrivingPane, setArrivingPane] = useState<'chat' | 'schedule' | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(isSplitViewport)
  // Dragged pane widths, desktop only (the handles are not rendered below 1024px, where the layout
  // is a rail or a drawer and there is nothing to resize). `null` keeps the CSS default.
  const [sidebarWidth, setSidebarWidth] = useStoredSize('bytan.assistant.sidebar-width')
  const [chatWidth, setChatWidth] = useStoredSize('bytan.assistant.chat-width')
  const workspaceRef = useRef<HTMLDivElement>(null)
  const historyRef = useRef<HTMLElement>(null)
  const conversationRef = useRef<HTMLDivElement>(null)
  const chatPaneRef = useRef<HTMLElement>(null)
  const chatHeadingRef = useRef<HTMLHeadingElement>(null)
  const scheduleHeadingRef = useRef<HTMLHeadingElement>(null)
  const threadRef = useRef<HTMLDivElement>(null)
  const pendingRef = useRef<HTMLDivElement>(null)
  const affordanceRef = useRef<HTMLButtonElement>(null)
  /**
   * ≥1024px is the only layout where the conversation and the schedule are on screen together —
   * the same breakpoint the grid uses in RegistrationAssistantPage.css. Two things depend on it
   * that no class can express, because both change the *markup*, not its styling:
   *
   * 1. where the open question is rendered — in the thread, under the message that asks it, or
   *    docked above the composer. A class could only hide one of two copies, and two live copies
   *    of the same question mean two "Submit" buttons in the accessibility tree.
   * 2. whether the thread still needs its schedule entry, or whether the canvas beside it already
   *    is the schedule.
   *
   * Same use as `Menu` and `ProfileDialog`. Unlike `isSplitViewport()` above this is kept in sync,
   * because it decides where a control lives rather than which pane the student opened.
   */
  const splitView = useMediaQuery('(min-width: 1024px)')
  // Withholds the pane class on top of the global rule in index.css, never the other way round
  // (docs/design-system.md, "Motion — both surfaces").
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  // True once the open question has scrolled out of the thread's viewport, which is the only time
  // the compact affordance above the composer has a job to do.
  const [pendingOutOfView, setPendingOutOfView] = useState(false)
  const [chats, setChats] = useState([
    {
      id: 1,
      title: 'Fall semester plan',
      sections: [] as string[],
      requiredAnswer: undefined as QuestionAnswer | undefined,
      electiveAnswer: undefined as QuestionAnswer | undefined,
      drafts: {} as QuestionDrafts,
      messages: [] as string[],
    },
  ])
  const [activeChat, setActiveChat] = useState(1)

  // Each question's answered/open state (and any freeform messages) is carried per-chat, not just
  // its sections — otherwise switching away and back would re-derive "answered" from scratch and
  // reopen a question the student already submitted, even though the schedule pane still shows the
  // committed sections.
  function snapshotActiveChat(items: typeof chats) {
    return items.map((item) =>
      item.id === activeChat
        ? {
            ...item,
            sections: selected,
            requiredAnswer,
            electiveAnswer,
            drafts,
            messages: composerMessages,
          }
        : item,
    )
  }

  function switchChat(id: number) {
    // The row for the chat already on screen is a no-op, not a reload. Without this, the restore
    // below reads the snapshot taken on the way *in* to this chat — wiping whatever has been
    // ticked, typed or answered since.
    if (id === activeChat) return
    setChats((items) => snapshotActiveChat(items))
    const target = chats.find((item) => item.id === id)
    setSelected(target?.sections ?? [])
    setRequiredAnswer(target?.requiredAnswer)
    setElectiveAnswer(target?.electiveAnswer)
    setDrafts(target?.drafts ?? {})
    setComposerMessages(target?.messages ?? [])
    setActiveChat(id)
  }

  function handleLogout() {
    logoutMutation.mutate(undefined, {
      // `onSettled`, not `onSuccess`: a logout that fails on the network still ended the session
      // locally (`useLogout`), so the student must not be left on a signed-out workspace.
      onSettled: () => navigate(LOGIN_PATH),
    })
  }

  function newChat() {
    const id = Math.max(...chats.map((item) => item.id)) + 1
    setChats((items) => [
      ...snapshotActiveChat(items),
      {
        id,
        title: `Semester plan ${id}`,
        sections: [],
        requiredAnswer: undefined,
        electiveAnswer: undefined,
        drafts: {},
        messages: [],
      },
    ])
    setActiveChat(id)
    setSelected([])
    setRequiredAnswer(undefined)
    setElectiveAnswer(undefined)
    setDrafts({})
    setComposerMessages([])
    setCanvasOpen(true)
  }

  /**
   * Every way the student moves between the conversation and the schedule. Above 1024px the two
   * are side by side, so this only rearranges the row: nothing arrives and focus stays put.
   */
  function showPane(pane: 'chat' | 'schedule') {
    // `flushSync` so the receiving heading exists and is focusable below: the schedule is not
    // rendered yet, and the conversation is still `display: none`. Focus hangs off the press, not
    // off a state value — a value can be set to what it already holds, and then nothing moves.
    // Nothing here suspends today; if these routes are ever code-split, this has to be revisited.
    flushSync(() => {
      setCanvasOpen(pane === 'schedule')
      setCanvasExpanded(false)
      if (!splitView && !reduceMotion) setArrivingPane(pane)
    })
    if (splitView) return
    const heading = pane === 'chat' ? chatHeadingRef.current : scheduleHeadingRef.current
    heading?.focus()
  }

  /**
   * Drops the class once its own animation has finished, so no pane sits on a held
   * `transform: none` from the fill mode. Guarded on the target: both panes carry descendants that
   * animate — the question card's choices, the timetable's landing sections — and those bubble.
   */
  function endArrival(event: AnimationEvent<HTMLElement>) {
    if (event.target === event.currentTarget) setArrivingPane(null)
  }

  const allRequired = requiredSections.every((section) => selected.includes(section.id))
  const electiveSelected = electiveSections.some((section) => selected.includes(section.id))
  const activeSections = useMemo(
    () => SECTIONS.filter((section) => selected.includes(section.id)),
    [selected],
  )
  const completed = Number(allRequired) + Number(electiveSelected)

  /** The draft in progress for a question, seeded from what that group already has committed. */
  function draftFor(key: QuestionKey, committed: string[]): QuestionDraft {
    return drafts[key] ?? seededDraft(committed)
  }

  /** Applied to the newest draft rather than to this render's copy, so batched changes compose. */
  function updateDraft(
    key: QuestionKey,
    committed: string[],
    update: (current: QuestionDraft) => QuestionDraft,
  ) {
    setDrafts((current) => ({ ...current, [key]: update(current[key] ?? seededDraft(committed)) }))
  }

  /** Answered or skipped: there is no answer in progress any more. */
  function clearDraft(key: QuestionKey) {
    setDrafts((current) => ({ ...current, [key]: undefined }))
  }

  /** Commit an answer: the submitted ids replace whatever that group had selected before. */
  function commit(group: Section[], answer: QuestionAnswer) {
    const groupIds = new Set(group.map((section) => section.id))
    setSelected((current) => [
      ...current.filter((id) => !groupIds.has(id)),
      ...answer.selected.filter((id) => groupIds.has(id)),
    ])
  }

  // What each group already has on the timetable, and so what a fresh draft starts from: reopening
  // pre-ticks it, which makes "Change" an edit rather than a redo. Derived rather than stored —
  // `selected` is already the single source of truth for what was committed. The card's own
  // `initialSelected` is not passed with it: it seeds state the card only keeps when the caller
  // does not, and here the page does.
  const requiredCommitted = selected.filter((id) =>
    requiredSections.some((section) => section.id === id),
  )
  const electiveCommitted = selected.filter((id) =>
    electiveSections.some((section) => section.id === id),
  )

  // Both questions defined once, so the same definition renders either docked above the composer
  // (while open) or inline in the thread (once answered) without duplicating its options.
  const requiredQuestion: ComponentProps<typeof QuestionCard> = {
    question: 'Which sections do you want for your required courses?',
    mode: 'multi',
    options: requiredSections.map((section) => toOption(section)),
    answer: requiredAnswer,
    draft: draftFor('required', requiredCommitted),
    onDraftChange: (update) => updateDraft('required', requiredCommitted, update),
    onSubmit: (answer) => {
      setRequiredAnswer(answer)
      commit(requiredSections, answer)
      clearDraft('required')
      setLastAnnouncement(`Required courses updated: ${answer.selected.length} selected.`)
    },
    onSkip: () => {
      setRequiredAnswer({ selected: [] })
      clearDraft('required')
    },
    onReopen: () => setRequiredAnswer(undefined),
  }

  const electiveQuestion: ComponentProps<typeof QuestionCard> = {
    question: 'Choose one course from the Data Science elective group.',
    mode: 'single',
    // Not locked behind `allRequired` any more. The assistant asks one question at a time, so by
    // the time this one is on screen the required question has already been answered — and if the
    // student skipped it, locking every option here left them staring at a question with no
    // answerable row in it.
    options: electiveSections.map((section) => toOption(section)),
    answer: electiveAnswer,
    draft: draftFor('elective', electiveCommitted),
    onDraftChange: (update) => updateDraft('elective', electiveCommitted, update),
    onSubmit: (answer) => {
      setElectiveAnswer(answer)
      commit(electiveSections, answer)
      clearDraft('elective')
      setLastAnnouncement(`Elective updated: ${answer.selected.length} selected.`)
    },
    onSkip: () => {
      setElectiveAnswer({ selected: [] })
      clearDraft('elective')
    },
    onReopen: () => setElectiveAnswer(undefined),
  }

  /**
   * The assistant asks one thing at a time.
   *
   * Below 1024px it is docked above the composer: the conversation is the only pane on screen,
   * the composer is where the student is already looking, and a question buried in the thread
   * scrolls away as soon as the next message arrives.
   *
   * At 1024px and up the thread is a narrow column beside the schedule, and docking split the
   * decision in two — the instruction at the top, the question it refers to pinned a screen-height
   * below it, with nothing in between. There it stays in the thread, directly under the message
   * that asks it, and the affordance above the composer shrinks to one line that leads back to it.
   */
  const activeQuestion =
    requiredAnswer === undefined
      ? requiredQuestion
      : electiveAnswer === undefined
        ? electiveQuestion
        : undefined

  // While a question is open there is no answer to change, and the X skips it. One set of props
  // for both placements, so moving across the breakpoint never changes what the card can do.
  const openQuestionProps: ComponentProps<typeof QuestionCard> | null = activeQuestion
    ? { ...activeQuestion, onReopen: undefined, onDismiss: activeQuestion.onSkip }
    : null

  // Which question is currently in the thread, or `null` when none is — the question text is what
  // identifies it, so the observer below re-runs when the thread moves on to the next one.
  const threadQuestion = splitView && activeQuestion ? activeQuestion.question : null
  /**
   * The thread's own way into the schedule. It is the only one below 640px, where the header that
   * carries the calendar button is hidden — so it goes away exactly in the one layout that already
   * shows the whole canvas beside the conversation, and stays everywhere else.
   */
  const showScheduleShortcut = !(splitView && canvasOpen)

  useEffect(() => {
    // A newly opened question starts in view: it has just been rendered where the student is
    // reading. Without this, the affordance for the question before it would still be on screen
    // until the observer's first callback corrected it.
    setPendingOutOfView(false)
    const node = threadQuestion === null ? null : pendingRef.current
    if (!node) return
    if (typeof IntersectionObserver === 'undefined') {
      // No observer to ask. Showing the affordance costs one line; hiding it could leave the
      // student with no way back to the question, so the fallback is to show it.
      setPendingOutOfView(true)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        const outOfView = entry !== undefined && !entry.isIntersecting
        setPendingOutOfView(outOfView)
        // The affordance is about to be removed. A student who had tabbed to it and then scrolled
        // with a wheel or a trackpad would be left with focus on <body>; hand it to the question
        // instead, which is where pressing the affordance would have put it.
        if (
          !outOfView &&
          affordanceRef.current !== null &&
          document.activeElement === affordanceRef.current
        ) {
          node.focus({ preventScroll: true })
        }
      },
      { root: threadRef.current },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [threadQuestion])

  /** Bring the open question back on screen and hand it focus, so the keyboard follows the eye. */
  function revealPendingQuestion() {
    const node = pendingRef.current
    if (!node) return
    // No `behavior: 'smooth'`: a programmatic smooth scroll ignores `prefers-reduced-motion`.
    node.scrollIntoView({ block: 'center' })
    // `preventScroll`, because `focus()` scrolls the element into view the way `block: 'nearest'`
    // would — which would undo the centring above for a question taller than the thread.
    node.focus({ preventScroll: true })
  }

  /**
   * The open question as it sits in the thread. The ref is what the affordance above the composer
   * scrolls to and focuses. The key is not what keeps one question's answer out of the next one —
   * the drafts above are per question and per chat for that — it is what makes the next question
   * arrive as a new card: collapsed reset, entrance animation replayed.
   */
  const threadQuestionSlot =
    threadQuestion === null || openQuestionProps === null ? null : (
      <QuestionCard key={threadQuestion} {...openQuestionProps} ref={pendingRef} />
    )

  return (
    <main className="relative min-h-dvh overflow-hidden bg-[var(--color-bg)] p-2 sm:p-3">
      <div
        className="pointer-events-none absolute -left-24 -top-32 size-[30rem] rounded-full bg-[var(--color-primary)]/16 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-40 right-0 size-[34rem] rounded-full bg-[var(--color-info)]/12 blur-3xl"
        aria-hidden="true"
      />

      {/* Backdrop for the phone drawer. A real button so it is reachable and announced, rather
          than a div that only a mouse can dismiss. */}
      {sidebarOpen ? (
        <button
          type="button"
          aria-label="Close chat history"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-20 animate-veil bg-[var(--color-fg)]/20 sm:hidden"
        />
      ) : null}

      <div
        ref={workspaceRef}
        className={cn('registration-workspace', !sidebarOpen && 'sidebar-collapsed')}
        style={
          {
            '--sidebar-width': sidebarWidth ? `${sidebarWidth}px` : undefined,
            '--chat-width': chatWidth ? `${chatWidth}px` : undefined,
          } as CSSProperties
        }
      >
        {/* `animate-drawer` only has somewhere to travel from on a phone, where the island is
            fixed to the left edge; at wider widths it is a grid column that never moves, and the
            keyframe resolves to no offset. */}
        <aside
          ref={historyRef}
          id="chat-history"
          className="workspace-island history-island max-sm:animate-drawer"
          aria-label="Chat history and profile"
        >
          <div className="flex items-center justify-between gap-2 p-3">
            {sidebarOpen && (
              <span className="flex items-center gap-2 px-2 text-sm font-semibold tracking-wide">
                <BrandMark />
                BYTAN
              </span>
            )}
            <button
              type="button"
              className="workspace-icon rail-toggle"
              aria-label={sidebarOpen ? 'Collapse history' : 'Open history'}
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen(!sidebarOpen)}
            >
              {sidebarOpen ? (
                <PanelLeftClose size={18} aria-hidden="true" />
              ) : (
                /* Collapsed, the rail's top slot is the logo, and hover or keyboard focus reveals
                   what the button actually does — except on a touch screen, which has neither and
                   where the chevron is shown outright. The stacking, the cross-fade and that
                   fallback are `.rail-toggle-*` in RegistrationAssistantPage.css, which is also
                   where the reasoning lives. Neither icon is ever the button's accessible name;
                   that stays the `aria-label` above. */
                <>
                  <BrandMark className="rail-toggle-mark h-3.5" />
                  <PanelLeftOpen size={18} aria-hidden="true" className="rail-toggle-chevron" />
                </>
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={newChat}
            className="mx-3 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--color-surface)]/75 px-2 text-sm"
            aria-label="New chat"
          >
            <Plus size={18} />
            {sidebarOpen && <span>New chat</span>}
          </button>
          <nav aria-label="Conversations" className="min-h-0 flex-1 overflow-y-auto px-3 py-6">
            {sidebarOpen && (
              <p className="mb-3 px-2 text-xs text-[var(--color-fg-muted)]">Your chats</p>
            )}
            {chats.map((chat) => (
              <button
                type="button"
                key={chat.id}
                title={chat.title}
                aria-current={activeChat === chat.id ? 'page' : undefined}
                onClick={() => switchChat(chat.id)}
                className={cn(
                  'mb-1 flex min-h-11 w-full items-center gap-2 rounded-xl px-2 text-left text-sm',
                  // Collapsed to the rail the icon is the whole button, so it sits in the middle
                  // like the toggle and New chat above it.
                  !sidebarOpen && 'justify-center px-0',
                  activeChat === chat.id && 'bg-[var(--color-primary)]/10',
                )}
              >
                <MessageSquare size={16} className="shrink-0" />
                {sidebarOpen && <span className="truncate">{chat.title}</span>}
              </button>
            ))}
          </nav>
          <div className="relative border-t border-[var(--color-border)]/40 p-3">
            {/* Was a direct `<Link to={PROFILE_PATH}>`. It is the account menu's trigger now
                (docs/design/account-menu.md): the profile is one click further away, and in
                exchange this row stops being a single-purpose link and becomes the account surface
                the whole app needs. `Profile` is the menu's first item and where focus lands, so it
                is still two keystrokes. A `<button>`, because opening a menu is an action — the
                navigation is still an `<a>`, inside the panel.

                Guarded on `account`: this screen only mounts behind `ProtectedRoute`, so in the
                app the session is always resolved by first paint. */}
            {account ? (
              <AccountMenu
                trigger="workspace"
                collapsed={!sidebarOpen}
                email={account.email}
                createdAt={account.created_at}
                onLogout={handleLogout}
                isLoggingOut={logoutMutation.isPending}
              />
            ) : null}
          </div>
        </aside>
        {sidebarOpen ? (
          // Sits in the 12px gap between the two islands, so it never covers either one.
          <ResizeHandle
            label="Resize chat history"
            controls="chat-history"
            value={sidebarWidth}
            // 18rem floor: the rail must still contain the account menu it opens (BYTAN-56).
            min={288}
            // Never so wide that the conversation and the schedule lose their floors; the CSS
            // clamps the same budget, so narrowing the window cannot undercut it either.
            max={() =>
              Math.min(
                440,
                (workspaceRef.current?.getBoundingClientRect().width ?? 0) - RAIL_BUDGET_PX,
              )
            }
            measure={() => historyRef.current?.getBoundingClientRect().width ?? 288}
            onResize={setSidebarWidth}
            onReset={() => setSidebarWidth(null)}
            className="hidden lg:flex"
            // The same clamp as the grid column, so the handle stays on the rail's real edge.
            style={{ left: 'clamp(18rem, var(--sidebar-width, 18rem), 100% - 714px)' }}
          />
        ) : null}
        <div
          ref={conversationRef}
          className={cn(
            'workspace-island conversation-island',
            canvasOpen && 'canvas-open',
            canvasExpanded && canvasOpen && 'canvas-expanded',
            chatWidth !== null && 'chat-resized',
          )}
        >
          <section
            ref={chatPaneRef}
            id="chat-pane"
            aria-labelledby="chat-heading"
            className={cn(
              'chat-pane relative flex min-w-0 flex-col overflow-hidden',
              arrivingPane === 'chat' && 'pane-arriving',
            )}
            onAnimationEnd={endArrival}
          >
            {/* On the conversation's right edge, beside the schedule's border — inside the chat
                pane, so it is laid out with it and never scrolls, and the schedule pane's markup
                stays the schedule's own. Only while both panes are side by side. */}
            {canvasOpen && !canvasExpanded ? (
              <ResizeHandle
                label="Resize conversation and schedule"
                controls="chat-pane"
                value={chatWidth}
                min={340}
                // The schedule keeps at least 360px: less and a day column cannot hold a slot.
                max={() => (conversationRef.current?.getBoundingClientRect().width ?? 1000) - 360}
                measure={() => chatPaneRef.current?.getBoundingClientRect().width ?? 420}
                onResize={setChatWidth}
                onReset={() => setChatWidth(null)}
                className="right-0 hidden lg:flex"
              />
            ) : null}
            {/* The page still needs exactly one <h1>, and the pane still needs the name that
                `aria-labelledby` points at — neither has to be on screen. A conversation does not
                need a label telling you it is a conversation. */}
            {/* Revealed while it holds keyboard focus, so a switch back to the conversation shows a
                ring the way the schedule's visible heading does. Absolute, so the thread stays put,
                and centred, which below 640px is the one strip of the header holding no control.
                `pointer-events-none` regardless: tapping the chip would not move focus off a
                `tabindex="-1"` heading, so it would never clear itself and whatever it covered
                would stay unreachable by touch. */}
            <h1
              id="chat-heading"
              ref={chatHeadingRef}
              tabIndex={-1}
              className="sr-only focus-visible:not-sr-only focus-visible:pointer-events-none focus-visible:absolute focus-visible:top-2 focus-visible:left-1/2 focus-visible:z-10 focus-visible:-translate-x-1/2 focus-visible:rounded-[var(--radius-sm)] focus-visible:bg-[var(--color-surface)] focus-visible:px-2 focus-visible:py-1 focus-visible:text-sm focus-visible:font-semibold focus-visible:shadow-[var(--shadow-sm)]"
            >
              Registration assistant
            </h1>

            {/* From `sm` up this bar carries the schedule toggle alone. Below it, the mobile header
                right underneath does the job, and two stacked bars would just eat the viewport. */}
            <header className="hidden h-12 shrink-0 items-center justify-end border-b border-white/45 px-3 sm:flex">
              <button
                type="button"
                aria-label={canvasOpen ? 'Hide schedule' : 'Open schedule'}
                aria-expanded={canvasOpen}
                onClick={() => showPane(canvasOpen ? 'chat' : 'schedule')}
                className="grid size-11 place-items-center rounded-full text-[var(--color-fg-muted)] hover:bg-[var(--color-surface)]/70"
              >
                <CalendarDays className="size-5" aria-hidden="true" />
              </button>
            </header>

            {/* The rail is a drawer on a phone, so the conversation needs its own way to reach
                history and to start a chat. Hidden from `sm` up, where the rail is back. */}
            <header className="flex shrink-0 items-center gap-1 border-b border-[var(--color-border)]/50 px-2 py-1.5 sm:hidden">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open chat history"
                aria-expanded={sidebarOpen}
                className="grid size-11 place-items-center rounded-full text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-muted)]"
              >
                <PanelLeftOpen className="size-5" aria-hidden="true" />
              </button>
              {/* `truncate` belongs on the text, not on this flex container: `text-overflow`
                  does not reach the anonymous flex item a bare text node becomes. */}
              <span className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold">
                <BrandMark />
                <span className="truncate">BYTAN</span>
              </span>
              <button
                type="button"
                onClick={newChat}
                aria-label="New chat"
                className="grid size-11 place-items-center rounded-full text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-muted)]"
              >
                <Plus className="size-5" aria-hidden="true" />
              </button>
            </header>

            <div ref={threadRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
              <div className="mx-auto max-w-2xl space-y-5">
                {/* Not rendered while the canvas is open beside the conversation: the schedule is
                    already on screen in full, and a second card claiming to be the schedule is the
                    louder of the two. Everywhere else it stays — below 640px the header that holds
                    the calendar button is hidden, so this is the only way in. */}
                {showScheduleShortcut ? (
                  <button
                    type="button"
                    onClick={() => showPane('schedule')}
                    className="flex w-full items-center gap-3 rounded-2xl border border-[var(--color-border)]/60 bg-[var(--color-surface)]/65 p-3 text-left"
                  >
                    <CalendarDays className="text-[var(--color-primary)]" size={22} />
                    <span className="flex-1 text-sm">
                      <strong className="block">Semester schedule</strong>
                      <span className="text-xs text-[var(--color-fg-muted)]">
                        {activeSections.length} sections · Open canvas
                      </span>
                    </span>
                    <Maximize2 size={16} />
                  </button>
                ) : null}
                <div className="flex items-start gap-2.5">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--color-primary)]/12">
                    <BrandMark className="h-2.5" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-3">
                    <p className="text-sm leading-6 text-[var(--color-fg)]">
                      I found <strong>3 required courses</strong> in your study plan. Choose the
                      sections you want and I’ll build the timetable on the right.
                    </p>
                    {requiredAnswer ? <QuestionCard {...requiredQuestion} /> : threadQuestionSlot}
                  </div>
                </div>

                {/* The rest of the exchange only exists once the first question is answered —
                    a thread that already shows the follow-up would be telling the student the
                    assistant asked something it has not asked yet. */}
                {requiredAnswer ? (
                  <>
                    <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-[var(--color-info-bg)] px-4 py-2.5 text-sm leading-6 text-[var(--color-fg)]">
                      Use those required courses. Then show me my elective options.
                    </div>

                    <div className="flex items-start gap-2.5">
                      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--color-primary)]/12">
                        <BrandMark className="h-2.5" />
                      </span>
                      <div className="min-w-0 flex-1 space-y-3">
                        <p className="text-sm leading-6 text-[var(--color-fg)]">
                          Choose <strong>1 course</strong> from the Data Science elective group.
                        </p>
                        {electiveAnswer ? (
                          <QuestionCard {...electiveQuestion} />
                        ) : (
                          threadQuestionSlot
                        )}
                      </div>
                    </div>
                  </>
                ) : null}

                {allRequired && electiveSelected ? (
                  <div className="flex items-start gap-2.5">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--color-success-bg)] text-[var(--color-success)]">
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                    </span>
                    <div className="rounded-2xl rounded-tl-md border border-[var(--color-success)]/25 bg-[var(--color-success-bg)]/75 px-4 py-3 text-sm leading-6 text-[var(--color-fg)]">
                      Your semester is complete. I checked these sample sections and found no
                      timetable conflicts.
                    </div>
                  </div>
                ) : null}

                {/* Freeform messages the student typed into the composer. There is no live
                    assistant behind them yet, so only the student's own bubble is echoed — see
                    the sr-only note below the composer. */}
                {composerMessages.map((message, index) => (
                  <div
                    key={`${index}-${message}`}
                    className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-[var(--color-info-bg)] px-4 py-2.5 text-sm leading-6 text-[var(--color-fg)]"
                  >
                    {message}
                  </div>
                ))}
              </div>
            </div>

            <div className="shrink-0 p-3 pt-0">
              {openQuestionProps !== null && threadQuestion === null ? (
                // Capped and scrollable: a long question must never push the composer off a phone
                // screen. 60vh leaves the input and one line of thread visible at 360px.
                <div
                  key={openQuestionProps.question}
                  className="mb-2 max-h-[60vh] animate-ask overflow-y-auto"
                >
                  <QuestionCard {...openQuestionProps} />
                </div>
              ) : null}

              {/* The desktop counterpart of that dock: one line, shown only once the question it
                  points at has scrolled out of the thread. It is a way back to the question, not a
                  second copy of it — the question text stays in exactly one place. */}
              {threadQuestion !== null && pendingOutOfView ? (
                <button
                  type="button"
                  ref={affordanceRef}
                  onClick={revealPendingQuestion}
                  className="mb-2 flex w-full items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-primary)]/35 bg-[var(--color-surface)] px-3 py-2 text-left text-xs shadow-[var(--shadow-sm)] transition-colors duration-150 ease-fluid hover:bg-[var(--color-surface-muted)]"
                >
                  <MessageCircleQuestion
                    className="size-4 shrink-0 text-[var(--color-primary)]"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate font-medium text-[var(--color-fg)]">
                    One question is waiting for your answer
                  </span>
                  <span className="shrink-0 text-[var(--color-fg-muted)]">Show it</span>
                </button>
              ) : null}
              <form
                ref={composerFormRef}
                onSubmit={(event) => {
                  event.preventDefault()
                  const input = event.currentTarget.elements.namedItem(
                    'assistant-input',
                  ) as HTMLInputElement
                  const message = input.value.trim()
                  if (!message) return
                  setComposerMessages((current) => [...current, message])
                  setLastAnnouncement(
                    'Message sent. Live assistant responses are not connected yet.',
                  )
                  event.currentTarget.reset()
                }}
                className="flex items-center gap-2 rounded-[1.35rem] border border-white/60 bg-[var(--color-surface)]/80 p-2 shadow-[var(--shadow-md)] backdrop-blur-2xl"
              >
                <button
                  type="button"
                  aria-label="Add attachment"
                  className="grid size-11 shrink-0 place-items-center rounded-full text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-muted)]"
                >
                  <Plus className="size-5" aria-hidden="true" />
                </button>
                <label htmlFor="assistant-input" className="sr-only">
                  Ask BYTAN
                </label>
                <input
                  id="assistant-input"
                  name="assistant-input"
                  placeholder="Ask BYTAN…"
                  className="h-10 min-w-0 flex-1 bg-transparent px-1 text-sm text-[var(--color-fg)] outline-none placeholder:text-[var(--color-fg-subtle)]"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--color-primary)] text-[var(--color-primary-fg)] shadow-[var(--shadow-sm)] transition-transform active:scale-95"
                >
                  <Send className="size-4" aria-hidden="true" />
                </button>
              </form>
              <p className="mt-2 text-center text-[10px] text-[var(--color-fg-subtle)]">
                BYTAN can make mistakes. Review your schedule before registration.
              </p>
              <p className="sr-only" aria-live="polite">
                {lastAnnouncement}
              </p>
            </div>
          </section>

          {canvasOpen && (
            <section
              id="schedule-canvas"
              aria-labelledby="schedule-heading"
              className={cn(
                'schedule-pane flex min-w-0 flex-col overflow-hidden bg-[var(--color-surface)]/45',
                arrivingPane === 'schedule' && 'pane-arriving',
              )}
              onAnimationEnd={endArrival}
            >
              <header className="flex h-16 shrink-0 items-center gap-3 border-b border-white/45 px-5">
                <CalendarDays className="size-5 text-[var(--color-primary)]" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <h2
                    id="schedule-heading"
                    ref={scheduleHeadingRef}
                    tabIndex={-1}
                    className="truncate text-sm font-semibold text-[var(--color-fg)]"
                  >
                    Semester schedule
                  </h2>
                  <p className="text-xs text-[var(--color-fg-muted)]">
                    Live canvas · {activeSections.length} selected sections
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Collapse schedule"
                  onClick={() => showPane('chat')}
                  className="grid size-11 place-items-center rounded-full text-[var(--color-fg-muted)] hover:bg-[var(--color-surface)]/70"
                >
                  <X className="size-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={canvasExpanded ? 'Restore split view' : 'Expand schedule'}
                  onClick={() => setCanvasExpanded(!canvasExpanded)}
                  className="grid size-11 place-items-center rounded-full text-[var(--color-fg-muted)] hover:bg-[var(--color-surface)]/70"
                >
                  <Maximize2 className="size-4" aria-hidden="true" />
                </button>
              </header>

              <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
                <div className="mb-4 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl border border-white/55 bg-[var(--color-surface)]/58 p-4 backdrop-blur-xl">
                    <p className="text-xs text-[var(--color-fg-muted)]">Registration progress</p>
                    <p className="mt-1 text-2xl font-semibold text-[var(--color-fg)]">
                      {completed}/2
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/55 bg-[var(--color-surface)]/58 p-4 backdrop-blur-xl">
                    <p className="text-xs text-[var(--color-fg-muted)]">Selected sections</p>
                    <p className="mt-1 text-2xl font-semibold text-[var(--color-fg)]">
                      {activeSections.length}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/55 bg-[var(--color-surface)]/58 p-4 backdrop-blur-xl">
                    <p className="text-xs text-[var(--color-fg-muted)]">Conflicts</p>
                    <p className="mt-1 flex items-center gap-2 text-2xl font-semibold text-[var(--color-success)]">
                      <CheckCircle2 className="size-5" aria-hidden="true" />0
                    </p>
                  </div>
                </div>

                {/* Below `sm` the weekly grid becomes a list grouped by day. Five day columns need
                    ~32rem, so on a 360px screen the grid could only be reached by scrolling
                    sideways — which the design system does not accept for a timetable. The list is
                    the same data, in reading order. */}
                <div className="rounded-2xl border border-white/55 bg-[var(--color-surface)]/62 p-3 shadow-[var(--shadow-sm)] backdrop-blur-xl sm:hidden">
                  {activeSections.length ? (
                    <div className="space-y-4">
                      {DAYS.filter((day) =>
                        activeSections.some((section) => section.day === day),
                      ).map((day) => (
                        <div key={day}>
                          <h4 className="text-xs font-semibold tracking-wide text-[var(--color-fg-muted)] uppercase">
                            {day}
                          </h4>
                          <ul className="mt-2 space-y-2">
                            {activeSections
                              .filter((section) => section.day === day)
                              .sort((a, b) => a.start - b.start)
                              .map((section) => (
                                <li
                                  key={section.id}
                                  style={{
                                    animationDelay: `${activeSections.indexOf(section) * 45}ms`,
                                  }}
                                  className={cn(
                                    'animate-land rounded-xl border p-3',
                                    section.kind === 'required'
                                      ? 'border-[var(--color-primary)]/35 bg-[var(--color-primary)]/12'
                                      : 'border-[var(--color-info)]/35 bg-[var(--color-info-bg)]/85',
                                  )}
                                >
                                  <p className="text-sm font-semibold text-[var(--color-fg)]">
                                    {section.code} · {section.course}
                                  </p>
                                  <p className="mt-0.5 text-xs text-[var(--color-fg-muted)]">
                                    {section.start}:00–{section.end}:00 · {section.teacher}
                                  </p>
                                </li>
                              ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-6 text-center text-sm text-[var(--color-fg-muted)]">
                      No sections yet. Answer the assistant&rsquo;s question and your timetable
                      builds here.
                    </p>
                  )}
                </div>

                <div className="hidden overflow-x-auto rounded-2xl border border-white/55 bg-[var(--color-surface)]/62 p-2 shadow-[var(--shadow-sm)] backdrop-blur-xl sm:block">
                  <div className="min-w-[32rem]">
                    <div className="grid grid-cols-[3.5rem_repeat(5,minmax(0,1fr))] overflow-hidden rounded-xl border border-[var(--color-border)]/70">
                      <div className="bg-[var(--color-surface-muted)]/65" />
                      {DAYS.map((day) => (
                        <div
                          key={day}
                          className="border-b border-l border-[var(--color-border)]/70 bg-[var(--color-surface-muted)]/65 px-2 py-3 text-center text-xs font-semibold text-[var(--color-fg)]"
                        >
                          {day}
                        </div>
                      ))}
                      {HOURS.map((hour) => (
                        <div key={hour} className="contents">
                          <div className="h-14 border-t border-[var(--color-border)]/70 px-2 py-2 text-[11px] text-[var(--color-fg-subtle)]">
                            {hour}:00
                          </div>
                          {DAYS.map((day) => {
                            const section = activeSections.find(
                              (item) => item.day === day && item.start === hour,
                            )
                            return (
                              <div
                                key={`${day}-${hour}`}
                                className="relative h-14 border-l border-t border-[var(--color-border)]/70 p-1"
                              >
                                {section ? (
                                  <div
                                    style={{
                                      height: `calc(${section.end - section.start} * 3.5rem - 0.5rem)`,
                                      // Micro cascade, 45ms apart — the timetable fills in the
                                      // order the sections were chosen instead of all at once.
                                      animationDelay: `${activeSections.indexOf(section) * 45}ms`,
                                    }}
                                    className={cn(
                                      'absolute inset-x-1 top-1 z-10 animate-land overflow-hidden rounded-lg border px-2 py-1.5 shadow-[var(--shadow-sm)]',
                                      section.kind === 'required'
                                        ? 'border-[var(--color-primary)]/35 bg-[var(--color-primary)]/12'
                                        : 'border-[var(--color-info)]/35 bg-[var(--color-info-bg)]/85',
                                    )}
                                  >
                                    <strong className="block text-[11px] text-[var(--color-fg)]">
                                      {section.code}
                                    </strong>
                                    <span className="block truncate text-[10px] text-[var(--color-fg-muted)]">
                                      {section.teacher}
                                    </span>
                                  </div>
                                ) : null}
                              </div>
                            )
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid gap-3">
                  <div className="rounded-2xl border border-white/55 bg-[var(--color-surface)]/58 p-4 backdrop-blur-xl">
                    <h3 className="text-sm font-semibold text-[var(--color-fg)]">
                      Selected sections
                    </h3>
                    {activeSections.length ? (
                      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                        {activeSections.map((section) => (
                          <li
                            key={section.id}
                            className="flex items-start gap-2 rounded-xl bg-[var(--color-surface)]/60 p-3 text-xs text-[var(--color-fg-muted)]"
                          >
                            <UserRound className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              <strong className="block text-[var(--color-fg)]">
                                {section.code} · {section.course}
                              </strong>
                              {section.day} {section.start}:00–{section.end}:00 · {section.teacher}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="mt-3 flex min-h-24 items-center justify-center rounded-xl border border-dashed border-[var(--color-border-strong)]/70 px-4 text-center text-sm text-[var(--color-fg-muted)]">
                        Choose sections in the chat and they will appear here.
                      </div>
                    )}
                  </div>

                  <aside className="rounded-2xl border border-white/55 bg-[var(--color-surface)]/58 p-4 backdrop-blur-xl">
                    <h3 className="text-sm font-semibold text-[var(--color-fg)]">
                      Registration plan
                    </h3>
                    <ol className="mt-3 space-y-3 text-xs">
                      <li className="flex items-center gap-2 text-[var(--color-fg-muted)]">
                        {allRequired ? (
                          <CheckCircle2 className="size-4 text-[var(--color-success)]" />
                        ) : (
                          <Circle className="size-4" />
                        )}
                        Required sections
                      </li>
                      <li className="flex items-center gap-2 text-[var(--color-fg-muted)]">
                        {electiveSelected ? (
                          <CheckCircle2 className="size-4 text-[var(--color-success)]" />
                        ) : (
                          <Circle className="size-4" />
                        )}
                        One elective
                      </li>
                      <li className="flex items-center gap-2 text-[var(--color-fg-muted)]">
                        {allRequired && electiveSelected ? (
                          <CheckCircle2 className="size-4 text-[var(--color-success)]" />
                        ) : (
                          <Circle className="size-4" />
                        )}
                        Review timetable
                      </li>
                    </ol>
                  </aside>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  )
}
