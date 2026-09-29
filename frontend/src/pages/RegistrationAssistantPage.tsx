import { useMemo, useRef, useState, type ComponentProps } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bot,
  CalendarDays,
  CheckCircle2,
  Maximize2,
  Plus,
  Send,
  Sparkles,
  PanelLeftClose,
  PanelLeftOpen,
  MessageSquare,
} from 'lucide-react'

import { AccountMenu } from '@/components/AccountMenu'
import { useAuth } from '@/features/auth/useAuth'
import { useLogout } from '@/features/auth/useLogout'
import { cn } from '@/lib/cn'
import { LOGIN_PATH } from '@/routes/paths'
import {
  QuestionCard,
  type QuestionAnswer,
  type QuestionOption,
} from '@/components/ui/QuestionCard'
import { ScheduleCanvas } from '@/features/schedule/ScheduleCanvas'
import type { ScheduleSection } from '@/features/schedule/types'
import '@/styles/workspace.css'
import './RegistrationAssistantPage.css'

/** The prototype's sections (BYTAN-30): fixture data until the timetable builder's API lands. */
type Section = ScheduleSection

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
  const [lastAnnouncement, setLastAnnouncement] = useState('')
  const composerFormRef = useRef<HTMLFormElement>(null)
  // Below 1024px only one pane fits, and the conversation is the one that must be there: it holds
  // the composer and the open question. The schedule is then opened on demand.
  const [canvasOpen, setCanvasOpen] = useState(isSplitViewport)
  const [canvasExpanded, setCanvasExpanded] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(isSplitViewport)
  const [chats, setChats] = useState([
    {
      id: 1,
      title: 'Fall semester plan',
      sections: [] as string[],
      requiredAnswer: undefined as QuestionAnswer | undefined,
      electiveAnswer: undefined as QuestionAnswer | undefined,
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
            messages: composerMessages,
          }
        : item,
    )
  }

  function switchChat(id: number) {
    setChats((items) => snapshotActiveChat(items))
    const target = chats.find((item) => item.id === id)
    setSelected(target?.sections ?? [])
    setRequiredAnswer(target?.requiredAnswer)
    setElectiveAnswer(target?.electiveAnswer)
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
        messages: [],
      },
    ])
    setActiveChat(id)
    setSelected([])
    setRequiredAnswer(undefined)
    setElectiveAnswer(undefined)
    setComposerMessages([])
    setCanvasOpen(true)
  }
  const allRequired = requiredSections.every((section) => selected.includes(section.id))
  const electiveSelected = electiveSections.some((section) => selected.includes(section.id))
  const activeSections = useMemo(
    () => SECTIONS.filter((section) => selected.includes(section.id)),
    [selected],
  )

  /** Commit an answer: the submitted ids replace whatever that group had selected before. */
  function commit(group: Section[], answer: QuestionAnswer) {
    const groupIds = new Set(group.map((section) => section.id))
    setSelected((current) => [
      ...current.filter((id) => !groupIds.has(id)),
      ...answer.selected.filter((id) => groupIds.has(id)),
    ])
  }

  // Both questions defined once, so the same definition renders either docked above the composer
  // (while open) or inline in the thread (once answered) without duplicating its options.
  const requiredQuestion: ComponentProps<typeof QuestionCard> = {
    question: 'Which sections do you want for your required courses?',
    mode: 'multi',
    options: requiredSections.map((section) => toOption(section)),
    answer: requiredAnswer,
    // Reopening pre-ticks whatever is actually on the timetable, so "Change" edits the answer
    // instead of making the student build it again from nothing. Derived rather than stored:
    // `selected` is already the single source of truth for what was committed.
    initialSelected: selected.filter((id) => requiredSections.some((section) => section.id === id)),
    onSubmit: (answer) => {
      setRequiredAnswer(answer)
      commit(requiredSections, answer)
      setLastAnnouncement(`Required courses updated: ${answer.selected.length} selected.`)
    },
    onSkip: () => setRequiredAnswer({ selected: [] }),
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
    initialSelected: selected.filter((id) => electiveSections.some((section) => section.id === id)),
    onSubmit: (answer) => {
      setElectiveAnswer(answer)
      commit(electiveSections, answer)
      setLastAnnouncement(`Elective updated: ${answer.selected.length} selected.`)
    },
    onSkip: () => setElectiveAnswer({ selected: [] }),
    onReopen: () => setElectiveAnswer(undefined),
  }

  /**
   * The assistant asks one thing at a time. The open question is docked above the composer, where
   * the student is already looking and typing — not buried in the thread, which scrolls away as
   * soon as the next message arrives.
   */
  const activeQuestion =
    requiredAnswer === undefined
      ? requiredQuestion
      : electiveAnswer === undefined
        ? electiveQuestion
        : undefined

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

      <div className={cn('registration-workspace', !sidebarOpen && 'sidebar-collapsed')}>
        {/* `animate-drawer` only has somewhere to travel from on a phone, where the island is
            fixed to the left edge; at wider widths it is a grid column that never moves, and the
            keyframe resolves to no offset. */}
        <aside
          className="workspace-island history-island max-sm:animate-drawer"
          aria-label="Chat history and profile"
        >
          <div className="flex items-center justify-between gap-2 p-3">
            {sidebarOpen && <span className="px-2 text-sm font-semibold tracking-wide">BYTAN</span>}
            <button
              type="button"
              className="workspace-icon"
              aria-label={sidebarOpen ? 'Collapse history' : 'Open history'}
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen(!sidebarOpen)}
            >
              {sidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
            </button>
          </div>
          <button
            type="button"
            onClick={newChat}
            className="mx-3 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--color-surface)]/75 px-2 text-sm"
            aria-label="New chat"
          >
            <Plus size={18} />
            {sidebarOpen && 'New chat'}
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
        <div
          className={cn(
            'workspace-island conversation-island',
            canvasOpen && 'canvas-open',
            canvasExpanded && canvasOpen && 'canvas-expanded',
          )}
        >
          <section
            aria-labelledby="chat-heading"
            className="chat-pane flex min-w-0 flex-col overflow-hidden"
          >
            {/* The page still needs exactly one <h1>, and the pane still needs the name that
                `aria-labelledby` points at — neither has to be on screen. A conversation does not
                need a label telling you it is a conversation. */}
            <h1 id="chat-heading" className="sr-only">
              Registration assistant
            </h1>

            {/* From `sm` up this bar carries the schedule toggle alone. Below it, the mobile header
                right underneath does the job, and two stacked bars would just eat the viewport. */}
            <header className="hidden h-12 shrink-0 items-center justify-end border-b border-white/45 px-3 sm:flex">
              <button
                type="button"
                aria-label={canvasOpen ? 'Hide schedule' : 'Open schedule'}
                aria-expanded={canvasOpen}
                onClick={() => {
                  setCanvasOpen(!canvasOpen)
                  setCanvasExpanded(false)
                }}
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
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">BYTAN</span>
              <button
                type="button"
                onClick={newChat}
                aria-label="New chat"
                className="grid size-11 place-items-center rounded-full text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-muted)]"
              >
                <Plus className="size-5" aria-hidden="true" />
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
              <div className="mx-auto max-w-2xl space-y-5">
                <button
                  type="button"
                  onClick={() => {
                    setCanvasOpen(true)
                    setCanvasExpanded(false)
                  }}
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
                <div className="flex items-start gap-2.5">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--color-primary)]/12 text-[var(--color-primary)]">
                    <Bot className="size-4" aria-hidden="true" />
                  </span>
                  <div className="space-y-3">
                    <p className="text-sm leading-6 text-[var(--color-fg)]">
                      I found <strong>3 required courses</strong> in your study plan. Choose the
                      sections you want and I’ll build the timetable on the right.
                    </p>
                    {requiredAnswer ? <QuestionCard {...requiredQuestion} /> : null}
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
                      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--color-primary)]/12 text-[var(--color-primary)]">
                        <Sparkles className="size-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1 space-y-3">
                        <p className="text-sm leading-6 text-[var(--color-fg)]">
                          Choose <strong>1 course</strong> from the Data Science elective group.
                        </p>
                        {electiveAnswer ? <QuestionCard {...electiveQuestion} /> : null}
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
              {activeQuestion ? (
                // Capped and scrollable: a long question must never push the composer off a phone
                // screen. 60vh leaves the input and one line of thread visible at 360px.
                <div
                  key={activeQuestion.question}
                  className="mb-2 max-h-[60vh] animate-ask overflow-y-auto"
                >
                  <QuestionCard
                    {...activeQuestion}
                    onReopen={undefined}
                    onDismiss={activeQuestion.onSkip}
                  />
                </div>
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
            <ScheduleCanvas
              sections={activeSections}
              steps={[
                { label: 'Required sections', done: allRequired },
                { label: 'One elective', done: electiveSelected },
                { label: 'Review timetable', done: allRequired && electiveSelected },
              ]}
              expanded={canvasExpanded}
              onToggleExpand={() => setCanvasExpanded(!canvasExpanded)}
              onCollapse={() => {
                setCanvasOpen(false)
                setCanvasExpanded(false)
              }}
            />
          )}
        </div>
      </div>
    </main>
  )
}
