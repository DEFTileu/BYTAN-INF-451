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
import { Link, useNavigate } from 'react-router-dom'
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Maximize2,
  Plus,
  Send,
  PanelLeftClose,
  PanelLeftOpen,
  Wrench,
} from 'lucide-react'

import { AccountMenu } from '@/components/AccountMenu'
import { BrandMark } from '@/components/ui/BrandMark'
import { Button } from '@/components/ui/Button'
import { ResizeHandle } from '@/components/ui/ResizeHandle'
import { Skeleton } from '@/components/ui/Skeleton'
import { useAuth } from '@/features/auth/useAuth'
import { useLogout } from '@/features/auth/useLogout'
import { useAssistantConversations } from '@/features/assistant/useAssistantConversations'
import { ChatHistoryRow } from '@/features/assistant/ChatHistoryRow'
import { useNewAssistantChat } from '@/features/assistant/useNewAssistantChat'
import { AssistantSections } from '@/features/assistant/AssistantSections'
import { AssistantToolActions } from '@/features/assistant/AssistantToolActions'
import { AssistantToolActivity } from '@/features/assistant/AssistantToolActivity'
import { assistantToolsCopy, type AssistantTool } from '@/features/assistant/assistantToolsCopy'
import { AssistantQuestionCard } from '@/features/assistant/AssistantQuestionCard'
import { useQuestionDrafts } from '@/features/assistant/useQuestionDrafts'
import { guidedCopy } from '@/features/assistant/guidedCopy'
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
import { ScheduleCanvas } from '@/features/schedule/ScheduleCanvas'
import { LiveCanvasBody } from '@/features/schedule/LiveCanvasBody'
import { TimetableAlternatives } from '@/features/schedule/TimetableAlternatives'
import { DraftPreferences } from '@/features/schedule/DraftPreferences'
import { useAssistantDraft } from '@/features/schedule/useAssistantDraft'
import type {
  AssistantChatResponse,
  AssistantQuestionAnswer,
  PreferencesRequest,
  SectionRead,
  TimetableRead,
} from '@/api/generated'
import { timeRange, type ScheduleSection } from '@/features/schedule/types'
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
    slot: 2,
    slots: 2,
    kind: 'required',
  },
  {
    id: 'se-b',
    course: 'Software Engineering',
    code: 'INF322',
    teacher: 'M. Sarsenov',
    day: 'Wed',
    slot: 5,
    slots: 2,
    kind: 'required',
  },
  {
    id: 'pm-a',
    course: 'Project Management',
    code: 'INF451',
    teacher: 'D. Kassenova',
    day: 'Thu',
    slot: 3,
    slots: 2,
    kind: 'required',
  },
  {
    id: 'ml-a',
    course: 'Machine Learning',
    code: 'INF431',
    teacher: 'B. Omirzak',
    day: 'Tue',
    slot: 6,
    slots: 2,
    kind: 'elective',
  },
  {
    id: 'viz-a',
    course: 'Data Visualization',
    code: 'INF432',
    teacher: 'S. Abdrakhman',
    day: 'Sat',
    slot: 2,
    slots: 2,
    kind: 'elective',
  },
  {
    id: 'mobile-a',
    course: 'Mobile Development',
    code: 'INF433',
    teacher: 'R. Tolegen',
    day: 'Fri',
    slot: 6,
    slots: 2,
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
    description: `${section.code} · ${section.day} ${timeRange(section)} · ${section.teacher}`,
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
type ChatReply = {
  message: string
  tool?: AssistantTool | null
  response: AssistantChatResponse | null
  draftRevision?: number
  status?: string
  greeting?: boolean
  saved?: boolean
}

/** A question nobody has touched yet starts from whatever that group already has committed. */
function seededDraft(committed: string[]): QuestionDraft {
  return { selected: committed, other: '' }
}

export function RegistrationAssistantPage() {
  const { account } = useAuth()
  return <RegistrationAssistantWorkspace key={account?.id ?? 'anonymous'} />
}

function RegistrationAssistantWorkspace() {
  // Keep the prototype question tool for later agent integration. Its scripted UI is hidden by
  // default while the normal sidebar, thread and composer stay mounted.
  const SHOW_MOCK_QUESTION_TOOL = import.meta.env.VITE_ENABLE_MOCK_QUESTION_TOOL === 'true'
  // The sidebar's account menu needs the identity to show and a way out. The mutation lives in `useLogout`, the navigation on settle lives here.
  const { account } = useAuth()
  const isLiveSduAccount = account?.profile_source === 'sdu_platform'
  const navigate = useNavigate()
  const logoutMutation = useLogout()
  const usesSavedWorkspace = Boolean(account) && (isLiveSduAccount || !SHOW_MOCK_QUESTION_TOOL)
  const conversations = useAssistantConversations(account?.id, usesSavedWorkspace)
  const assistantChat = conversations.chat
  const liveDraft = useAssistantDraft(account?.id, usesSavedWorkspace, conversations.draftId)
  const liveContext = `${account?.id ?? ''}:${liveDraft.activeId ?? 'new'}`
  const activeContext = useRef(liveContext)
  activeContext.current = liveContext
  const liveReplies: ChatReply[] = conversations.turns.map((turn) => ({
    message: turn.message,
    tool: turn.tool,
    response: turn.result ?? null,
    draftRevision: turn.draft_revision,
    status: turn.status,
    greeting: turn.action === 'start' || turn.result?.is_greeting,
    saved: true,
  }))
  const submission = assistantChat.variables
  const activeSubmission =
    submission &&
    typeof submission !== 'string' &&
    'conversationId' in submission &&
    submission.conversationId === conversations.activeId
      ? submission
      : undefined
  if (activeSubmission && !assistantChat.isIdle) {
    const savedIndex = conversations.turns.findIndex(
      (turn) => turn.request_id === activeSubmission.turn.request_id,
    )
    if (savedIndex < 0 || conversations.turns[savedIndex]?.status !== 'completed') {
      const reply: ChatReply = {
        message: activeSubmission.turn.message ?? '',
        tool: activeSubmission.turn.tool,
        response: assistantChat.data ?? null,
        draftRevision: conversations.turns[savedIndex]?.draft_revision ?? liveDraft.draft?.revision,
        status: assistantChat.isPending
          ? 'sending'
          : assistantChat.isError
            ? 'failed'
            : 'completed',
        greeting: activeSubmission.turn.action === 'start' || assistantChat.data?.is_greeting,
        saved: savedIndex >= 0,
      }
      if (savedIndex < 0) liveReplies.push(reply)
      else liveReplies[savedIndex] = reply
    }
  }
  const latestResponse = conversations.turns
    .filter((turn) => turn.status === 'completed')
    .at(-1)?.result
  const currentQuestion = latestResponse?.question ?? undefined
  const latestTurn = conversations.turns.at(-1)
  const currentPreview =
    latestTurn?.status === 'completed' && latestTurn.draft_revision === liveDraft.draft?.revision
      ? (latestTurn.result?.timetables ?? undefined)
      : undefined
  const builtPreview =
    !currentQuestion &&
    liveDraft.draft?.id === liveDraft.lastBuilt?.draft.id &&
    liveDraft.draft?.revision === liveDraft.lastBuilt?.draft.revision
      ? liveDraft.lastBuilt
      : undefined
  const canvasPreview = currentPreview ?? builtPreview?.alternatives
  const canvasPreviewRevision = currentPreview
    ? latestTurn?.draft_revision
    : builtPreview?.draft.revision
  const language = latestResponse?.language ?? latestResponse?.flow?.language ?? 'ru'
  const copy = guidedCopy(language)
  const toolCopy = assistantToolsCopy(language)
  const [toolsOpen, setToolsOpen] = useState(false)
  const toolsButtonRef = useRef<HTMLButtonElement>(null)
  const [questionDrafts, setQuestionDrafts] = useQuestionDrafts(account?.id)
  const bootstrapAttempt = useRef<string | null>(null)
  const bootstrapping = useRef(false)
  const [liveNotes, setLiveNotes] = useState<Record<string, string>>({})
  const [focusNewChat, setFocusNewChat] = useState(false)
  const [startPlanChatError, setStartPlanChatError] = useState(false)
  const newChatButtonRef = useRef<HTMLButtonElement>(null)
  const liveNote = liveNotes[liveContext] ?? liveDraft.draft?.note ?? ''
  const workspaceBusy =
    assistantChat.isPending ||
    liveDraft.busy ||
    (usesSavedWorkspace &&
      (liveDraft.loading ||
        conversations.loading ||
        conversations.busy ||
        conversations.pendingTurn))
  const creatingChat = useNewAssistantChat({
    createDraft: () => liveDraft.create(false),
    createConversation: conversations.create,
    onCreated: () => {
      setCanvasOpen(splitView)
      setComposerText('')
      setLastAnnouncement('New chat created. Your previous chats and plans are saved.')
    },
  })
  const busy = workspaceBusy || creatingChat.isPending
  const toolsDisabledReason =
    conversations.emptyWorkspace || conversations.error
      ? toolCopy.unavailable
      : busy || !liveDraft.draft
        ? toolCopy.busy
        : undefined
  function closeTools() {
    flushSync(() => setToolsOpen(false))
    toolsButtonRef.current?.focus({ preventScroll: true })
  }
  async function runTool(tool: AssistantTool) {
    if (toolsDisabledReason || !liveDraft.draft) return
    closeTools()
    try {
      const result = await conversations.send('', liveDraft.draft, {
        action: 'run_tool',
        tool,
        language,
      })
      setLastAnnouncement(result.reply)
    } catch {
      setLastAnnouncement(toolCopy.failure)
    }
  }
  useEffect(() => {
    if (!focusNewChat || busy) return
    newChatButtonRef.current?.focus()
    setFocusNewChat(false)
  }, [focusNewChat, busy])
  async function startChatForPlan() {
    if (!liveDraft.draft || busy) return
    setStartPlanChatError(false)
    try {
      await conversations.create(liveDraft.draft)
      setLastAnnouncement('Chat started for your saved plan.')
    } catch {
      setStartPlanChatError(true)
    }
  }
  async function startGuidedChat() {
    if (bootstrapping.current) return
    bootstrapping.current = true
    try {
      const draft = liveDraft.draft ?? (await liveDraft.ensureDraft())
      await conversations.send('', draft, { action: 'start', language: 'ru' })
    } catch {
      setLastAnnouncement(copy.failure)
    } finally {
      bootstrapping.current = false
    }
  }
  useEffect(() => {
    if (
      !usesSavedWorkspace ||
      conversations.emptyWorkspace ||
      bootstrapping.current ||
      busy ||
      conversations.error ||
      assistantChat.isError ||
      conversations.turns.length
    )
      return
    const key = conversations.activeId ?? `new-${account?.id}`
    if (bootstrapAttempt.current === key) return
    bootstrapAttempt.current = key
    void startGuidedChat()
  })
  async function submitQuestion(answer: AssistantQuestionAnswer, summary: string) {
    if (busy || !liveDraft.draft) return
    try {
      await conversations.send(summary.slice(0, 2000), liveDraft.draft, { answer, language })
      setLastAnnouncement(copy.labels.answered)
    } catch {
      setLastAnnouncement('Your answer was not saved. Retry without changing it.')
    }
  }
  async function revisitGuidedStep(action: 'change_courses' | 'change_preferences') {
    if (busy || !liveDraft.draft) return
    showPane('chat')
    try {
      await conversations.send('', liveDraft.draft, { action, language })
    } catch {
      setLastAnnouncement(copy.failure)
    }
  }
  const [selected, setSelected] = useState<string[]>([])
  // Which assistant questions have been answered, and with what. A question stays open until the
  // student submits it, so the timetable only ever reflects a decision they actually confirmed.
  const [requiredAnswer, setRequiredAnswer] = useState<QuestionAnswer>()
  const [electiveAnswer, setElectiveAnswer] = useState<QuestionAnswer>()
  // Fixture accounts echo freeform composer messages locally; live SDU accounts use the typed
  // assistant response. Both histories are chat-scoped, like section and question state.
  const [composerMessages, setComposerMessages] = useState<string[]>([])
  const [composerText, setComposerText] = useState('')
  const [assistantReplies, setAssistantReplies] = useState<ChatReply[]>([])
  const [scheduleNote, setScheduleNote] = useState('')
  /**
   * What the student has ticked and typed into the open question but not yet submitted.
   *
   * Held here rather than inside the card, because the card is remounted whenever the student
   * switches chat or the next question replaces it, and a half-made decision must survive that.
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
  const followThread = useRef(true)
  /**
   * ≥1024px is the only layout where the conversation and the schedule are on screen together —
   * the same breakpoint the grid uses in RegistrationAssistantPage.css. One thing depends on it
   * that no class can express, because it changes the *markup*, not its styling: whether the
   * thread still needs its schedule entry, or whether the canvas beside it already is the
   * schedule.
   *
   * Same use as `Menu` and `ProfileDialog`. Unlike `isSplitViewport()` above this is kept in sync,
   * because it decides where a control lives rather than which pane the student opened.
   */
  const splitView = useMediaQuery('(min-width: 1024px)')
  // Withholds the pane class on top of the global rule in index.css, never the other way round
  // (docs/design-system.md, "Motion — both surfaces").
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [chats, setChats] = useState([
    {
      id: 1,
      title: 'Fall semester plan',
      sections: [] as string[],
      requiredAnswer: undefined as QuestionAnswer | undefined,
      electiveAnswer: undefined as QuestionAnswer | undefined,
      drafts: {} as QuestionDrafts,
      messages: [] as string[],
      replies: [] as ChatReply[],
      scheduleNote: '',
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
            replies: assistantReplies,
            scheduleNote,
          }
        : item,
    )
  }

  function switchChat(id: number) {
    if (assistantChat.isPending) return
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
    setAssistantReplies(target?.replies ?? [])
    setScheduleNote(target?.scheduleNote ?? '')
    setComposerText('')
    assistantChat.reset()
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
    if (busy) return
    if (usesSavedWorkspace) {
      creatingChat.start()
      return
    }
    const id = Math.max(0, ...chats.map((item) => item.id)) + 1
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
        replies: [],
        scheduleNote: '',
      },
    ])
    setActiveChat(id)
    setSelected([])
    setRequiredAnswer(undefined)
    setElectiveAnswer(undefined)
    setDrafts({})
    setComposerMessages([])
    setAssistantReplies([])
    setScheduleNote('')
    setComposerText('')
    assistantChat.reset()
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

  // Both questions defined once: the same definition renders docked above the composer while open
  // and inline in the thread once answered, without duplicating its options.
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
   * The assistant asks one thing at a time. The open question is docked above the composer at
   * every width, where the student is already looking and typing — not buried in the thread, which
   * scrolls away as soon as the next message arrives.
   */
  const activeQuestion =
    usesSavedWorkspace || !SHOW_MOCK_QUESTION_TOOL
      ? undefined
      : requiredAnswer === undefined
        ? requiredQuestion
        : electiveAnswer === undefined
          ? electiveQuestion
          : undefined

  // While a question is open there is no answer to change, and the X skips it.
  const openQuestionProps: ComponentProps<typeof QuestionCard> | null = activeQuestion
    ? { ...activeQuestion, onReopen: undefined, onDismiss: activeQuestion.onSkip }
    : null

  /**
   * The thread's own way into the schedule. It is the only one below 640px, where the header that
   * carries the calendar button is hidden — so it goes away exactly in the one layout that already
   * shows the whole canvas beside the conversation, and stays everywhere else.
   */
  const showScheduleShortcut = !(splitView && canvasOpen)

  async function submitLiveMessage(message: string) {
    const trimmed = message.trim()
    if (!trimmed || busy || conversations.error || conversations.emptyWorkspace) return false
    const context = liveContext
    const currentDraft = liveDraft.draft
    try {
      const draft = currentDraft ?? (await liveDraft.ensureDraft())
      await conversations.send(trimmed, draft)
      if (activeContext.current !== context && !context.endsWith(':new')) return false
      setComposerText((current) => (current.trim() === trimmed ? '' : current))
      setLastAnnouncement('Assistant response received.')
      return true
    } catch {
      setLastAnnouncement('Message could not be sent. The text is still available to retry.')
      return false
    }
  }

  async function selectLiveSection(section: SectionRead) {
    if (busy) return
    try {
      const draft = await liveDraft.ensureDraft()
      if (!liveDraft.activeId) {
        const destination = `${account?.id ?? ''}:${draft.id}`
        setLiveNotes((current) => ({
          ...current,
          [destination]: current[liveContext] ?? draft.note,
        }))
      }
      const replaced = draft.sections
        .filter((item) => item.course_code === section.course_code && item.kind === section.kind)
        .map((item) => item.id)
      await liveDraft.save(draft, {
        course_codes: [...new Set([...draft.course_codes, section.course_code])],
        section_ids: [
          ...draft.section_ids.filter((id) => !replaced.includes(id) && id !== section.id),
          section.id,
        ],
      })
      setCanvasOpen(true)
      setLastAnnouncement(`Section ${section.id} saved to draft.`)
    } catch {
      setLastAnnouncement('Your selection was not saved. Retry the draft operation.')
    }
  }

  async function applyLiveVariant(
    timetable: TimetableRead,
    previewRevision: number | undefined,
    preferences?: PreferencesRequest,
  ) {
    if (busy) return
    if (previewRevision === undefined) {
      setLastAnnouncement('Build alternatives again before applying this variant.')
      return
    }
    try {
      const draft = await liveDraft.ensureDraft()
      if (!liveDraft.activeId) {
        const destination = `${account?.id ?? ''}:${draft.id}`
        setLiveNotes((current) => ({
          ...current,
          [destination]: current[liveContext] ?? draft.note,
        }))
      }
      await liveDraft.save(
        { ...draft, revision: previewRevision },
        {
          section_ids: timetable.sections.map((section) => section.id),
          course_codes: [...new Set(timetable.sections.map((section) => section.course_code))],
          ...(preferences ? { preferences } : {}),
        },
      )
      showPane('schedule')
      setLastAnnouncement('Variant applied and saved. Register manually in SDU.')
    } catch {
      setLastAnnouncement('Variant was not applied. Your saved choices remain.')
    }
  }

  function removeLiveSection(section: SectionRead, entireCourse: boolean) {
    const draft = liveDraft.draft
    if (!draft || busy) return
    const context = liveContext
    const removed = entireCourse
      ? draft.sections
          .filter((item) => item.course_code === section.course_code)
          .map((item) => item.id)
      : [section.id]
    const sectionIds = draft.section_ids.filter((id) => !removed.includes(id))
    void liveDraft
      .save(draft, {
        section_ids: sectionIds,
        ...(entireCourse
          ? { course_codes: draft.course_codes.filter((code) => code !== section.course_code) }
          : {}),
      })
      .then(({ draft: saved }) => {
        if (activeContext.current !== context) return
        setLastAnnouncement('Draft selection removed and saved.')
        requestAnimationFrame(() => {
          if (activeContext.current !== context) return
          const canvas = document.getElementById('schedule-canvas')
          const next = saved.sections[0]
          const label = next ? `Remove ${next.id}` : 'Choose sections'
          const action = Array.from(
            canvas?.querySelectorAll<HTMLButtonElement>('button') ?? [],
          ).find((button) => button.textContent === label)
          action?.focus()
        })
      })
      .catch(() => undefined)
  }

  async function sendLiveNote() {
    const note = liveNote.trim()
    const context = liveContext
    if (await submitLiveMessage(note))
      setLiveNotes((current) => {
        if ((current[context] ?? liveDraft.draft?.note ?? '').trim() !== note) return current
        return { ...current, [context]: '' }
      })
  }

  function submitComposerMessage() {
    const message = composerText.trim()
    if (!message || assistantChat.isPending) return
    if (usesSavedWorkspace) {
      void submitLiveMessage(message)
      return
    }
    setComposerMessages((current) => [...current, message])
    setLastAnnouncement('Message sent. Live assistant responses are not connected yet.')
    setComposerText('')
  }

  useEffect(() => {
    followThread.current = true
  }, [conversations.activeId, activeSubmission?.turn.request_id])

  const newestReply = liveReplies.at(-1)
  useEffect(() => {
    const thread = threadRef.current
    if (!thread || !followThread.current) return
    // The container's own scroll, not `scrollIntoView`: that would scroll every ancestor with it,
    // and its smooth form ignores `prefers-reduced-motion`.
    thread.scrollTop = thread.scrollHeight
  }, [
    activeQuestion?.question,
    currentQuestion?.id,
    conversations.activeId,
    liveReplies.length,
    newestReply?.response,
    newestReply?.status,
    assistantChat.progress,
  ])

  return (
    <main className="relative min-h-dvh overflow-clip bg-[var(--color-bg)] p-2 sm:p-3">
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
              <span className="flex items-center gap-3 px-2">
                <BrandMark data-bi="tMark" />
                <span data-bi="tWord" className="brand-wordmark">
                  BYTAN
                </span>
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
                  <BrandMark data-bi="tMark" className="rail-toggle-mark h-3.5" />
                  <PanelLeftOpen size={18} aria-hidden="true" className="rail-toggle-chevron" />
                </>
              )}
            </button>
          </div>
          <button
            type="button"
            ref={newChatButtonRef}
            onClick={newChat}
            disabled={busy}
            aria-describedby={assistantChat.isPending ? 'chat-switching-note' : undefined}
            className="mx-3 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--color-surface)]/75 px-2 text-sm"
            aria-label="New chat"
            data-bi-layer="1"
            data-bi-dx="-10"
          >
            <Plus size={18} />
            {sidebarOpen && <span>New chat</span>}
          </button>
          {creatingChat.isPending ? (
            <p role="status" className="px-3 py-2 text-xs text-[var(--color-fg-muted)]">
              {sidebarOpen ? 'Creating new chat…' : 'Creating…'}
            </p>
          ) : null}
          {creatingChat.isError ? (
            <div role="alert" className="px-3 py-2 text-sm">
              {sidebarOpen ? (
                <p>Could not create a new chat. Your current chat is unchanged.</p>
              ) : null}
              <button
                type="button"
                disabled={busy}
                className="min-h-11 underline"
                onClick={creatingChat.start}
                aria-label="Retry new chat"
              >
                {sidebarOpen ? 'Retry new chat' : 'Retry'}
              </button>
            </div>
          ) : null}
          <nav
            aria-label="Conversations"
            className="min-h-0 flex-1 overflow-y-auto px-3 py-6"
            data-bi-layer="1"
            data-bi-dx="-10"
          >
            {sidebarOpen && (
              <p className="mb-3 px-2 text-xs text-[var(--color-fg-muted)]">Your chats</p>
            )}
            {(usesSavedWorkspace ? conversations.summaries : chats).map((chat) => (
              <ChatHistoryRow
                key={chat.id}
                id={String(chat.id)}
                title={chat.title}
                active={
                  usesSavedWorkspace ? conversations.activeId === chat.id : activeChat === chat.id
                }
                collapsed={!sidebarOpen}
                disabled={busy}
                describedBy={assistantChat.isPending ? 'chat-switching-note' : undefined}
                onSelect={() => {
                  if (usesSavedWorkspace) {
                    const conversation = conversations.summaries.find((item) => item.id === chat.id)
                    if (conversation) conversations.select(conversation)
                    setComposerText('')
                    assistantChat.reset()
                  } else switchChat(Number(chat.id))
                }}
                onRename={async (title) => {
                  if (usesSavedWorkspace) {
                    const conversation = conversations.summaries.find((item) => item.id === chat.id)
                    if (conversation) await conversations.rename(conversation, title)
                  } else {
                    setChats((items) =>
                      items.map((item) => (item.id === chat.id ? { ...item, title } : item)),
                    )
                  }
                  setLastAnnouncement(`Chat renamed to ${title}.`)
                }}
                onDelete={async () => {
                  if (usesSavedWorkspace) {
                    await conversations.remove(String(chat.id))
                  } else {
                    if (activeChat === chat.id) {
                      const next = chats.find((item) => item.id !== chat.id)
                      if (next) switchChat(next.id)
                      else {
                        const replacementId = chat.id + 1
                        setChats([
                          {
                            ...chat,
                            id: replacementId,
                            title: `Semester plan ${replacementId}`,
                            sections: [],
                            requiredAnswer: undefined,
                            electiveAnswer: undefined,
                            drafts: {},
                            messages: [],
                            replies: [],
                            scheduleNote: '',
                          },
                        ])
                        setActiveChat(replacementId)
                        setSelected([])
                        setRequiredAnswer(undefined)
                        setElectiveAnswer(undefined)
                        setDrafts({})
                        setComposerMessages([])
                        setAssistantReplies([])
                        setScheduleNote('')
                        setComposerText('')
                      }
                    }
                    if (chats.length > 1)
                      setChats((items) => items.filter((item) => item.id !== chat.id))
                  }
                  setLastAnnouncement(
                    usesSavedWorkspace ? 'Chat deleted. Your saved plan stays.' : 'Chat deleted.',
                  )
                  setFocusNewChat(true)
                }}
              />
            ))}
            {usesSavedWorkspace && conversations.hasMore ? (
              <button
                type="button"
                className="min-h-11 px-2 text-sm underline"
                onClick={() => void conversations.loadMore()}
              >
                More chats
              </button>
            ) : null}
          </nav>
          <div
            className="relative border-t border-[var(--color-border)]/40 p-3"
            data-bi-layer="1"
            data-bi-dx="-10"
          >
            <Link
              to="/courses"
              aria-label="Courses"
              title="Courses"
              className={cn(
                'courses-link mb-2 flex min-h-11 w-full items-center gap-3 rounded-xl px-1 text-left text-sm hover:bg-[var(--color-surface)]/70',
                !sidebarOpen && 'justify-center',
              )}
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--color-primary)]/15 text-[var(--color-primary)]">
                <BookOpen size={18} aria-hidden="true" />
              </span>
              {sidebarOpen ? <span className="truncate">Courses</span> : null}
            </Link>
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
                fullName={[account.first_name, account.last_name].filter(Boolean).join(' ')}
                createdAt={account.created_at}
                isAdmin={account.is_admin}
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
              'chat-pane relative flex min-w-0 flex-col overflow-clip',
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
            <header
              className="hidden h-12 shrink-0 items-center justify-end border-b border-white/45 px-3 sm:flex"
              data-bi-layer="0"
              data-bi-dy="-6"
            >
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
                data-bi-layer="0"
                data-bi-dy="-6"
              >
                <PanelLeftOpen className="size-5" aria-hidden="true" />
              </button>
              {/* `truncate` belongs on the text, not on this flex container: `text-overflow`
                  does not reach the anonymous flex item a bare text node becomes. */}
              <span className="flex min-w-0 flex-1 items-center gap-3">
                <BrandMark data-bi="tMark" />
                <span data-bi="tWord" className="brand-wordmark truncate">
                  BYTAN
                </span>
              </span>
              <button
                type="button"
                onClick={newChat}
                disabled={busy}
                aria-describedby={assistantChat.isPending ? 'chat-switching-note' : undefined}
                aria-label="New chat"
                className="grid size-11 place-items-center rounded-full text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-muted)]"
                data-bi-layer="0"
                data-bi-dy="-6"
              >
                <Plus className="size-5" aria-hidden="true" />
              </button>
            </header>

            <div
              ref={threadRef}
              onScroll={(event) => {
                const thread = event.currentTarget
                followThread.current =
                  thread.scrollHeight - thread.scrollTop - thread.clientHeight <= 48
              }}
              className="chat-thread min-h-0 flex-1 overflow-y-auto px-4 py-5"
            >
              <div className="mx-auto w-full max-w-2xl space-y-5" data-bi-layer="3" data-bi-dy="8">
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
                        {usesSavedWorkspace
                          ? liveDraft.draft?.section_ids.length
                            ? `${liveDraft.draft.section_ids.length} sections · Open saved draft`
                            : currentPreview
                              ? 'Preview · Open canvas'
                              : latestResponse?.flow?.selected_course_codes?.length
                                ? `${latestResponse.flow.selected_course_codes.length} courses selected · Open canvas`
                                : copy.choose
                          : `${activeSections.length} sections · Open canvas`}
                      </span>
                    </span>
                    <Maximize2 size={16} />
                  </button>
                ) : null}
                {!usesSavedWorkspace ? (
                  <div className="flex items-start gap-2.5">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--color-primary)]/12">
                      <BrandMark className="h-2.5" />
                    </span>
                    <div className="min-w-0 flex-1 space-y-3">
                      <p className="text-sm leading-6 text-[var(--color-fg)]">
                        {SHOW_MOCK_QUESTION_TOOL ? (
                          <>
                            I found <strong>3 required courses</strong> in your study plan. Choose
                            the sections you want and I’ll build the timetable on the right.
                          </>
                        ) : (
                          <>
                            Welcome to BYTAN. Open your semester schedule with the calendar button.
                          </>
                        )}
                      </p>
                      {SHOW_MOCK_QUESTION_TOOL && requiredAnswer ? (
                        <QuestionCard {...requiredQuestion} />
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {/* The rest of the exchange only exists once the first question is answered —
                    a thread that already shows the follow-up would be telling the student the
                    assistant asked something it has not asked yet. */}
                {!usesSavedWorkspace && SHOW_MOCK_QUESTION_TOOL && requiredAnswer ? (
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
                        {SHOW_MOCK_QUESTION_TOOL && electiveAnswer ? (
                          <QuestionCard {...electiveQuestion} />
                        ) : null}
                      </div>
                    </div>
                  </>
                ) : null}

                {!usesSavedWorkspace &&
                SHOW_MOCK_QUESTION_TOOL &&
                allRequired &&
                electiveSelected ? (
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
                {usesSavedWorkspace && conversations.emptyWorkspace ? (
                  <div className="space-y-3 text-sm">
                    <p role="status">
                      No chat selected. Choose a chat or start one for your saved plan.
                    </p>
                    {liveDraft.draft ? (
                      <button
                        type="button"
                        disabled={busy}
                        className="min-h-11 rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 font-medium hover:bg-[var(--color-surface-muted)]"
                        onClick={() => void startChatForPlan()}
                      >
                        Start chat for this plan
                      </button>
                    ) : null}
                    {startPlanChatError ? (
                      <p role="alert">Could not start a chat for this plan. Try again.</p>
                    ) : null}
                  </div>
                ) : null}
                {usesSavedWorkspace && conversations.loading ? (
                  <div role="status" aria-label="Loading saved chat" className="space-y-3">
                    <Skeleton className="ml-auto h-12 w-2/3" />
                    <Skeleton className="h-24 w-4/5" />
                    <span className="sr-only">Loading saved chat…</span>
                  </div>
                ) : null}
                {usesSavedWorkspace && conversations.error ? (
                  <div role="alert">
                    <p>Could not load or update chat history.</p>
                    <button
                      type="button"
                      className="min-h-11 px-3 underline"
                      onClick={conversations.retry}
                    >
                      Reload chat history
                    </button>
                  </div>
                ) : null}
                {usesSavedWorkspace && conversations.hasOlder ? (
                  <button
                    type="button"
                    className="min-h-11 px-3 underline"
                    onClick={() => void conversations.loadOlder()}
                  >
                    Earlier messages
                  </button>
                ) : null}
                {(usesSavedWorkspace ? liveReplies : assistantReplies).map(
                  ({ message, tool, response, draftRevision, status, greeting, saved }, index) =>
                    !response ? (
                      <div key={`${index}-${message}`} className="space-y-2">
                        {!greeting ? (
                          <p className="ml-auto max-w-[85%] rounded-2xl bg-[var(--color-info-bg)] px-4 py-2.5 text-sm">
                            {tool ? toolCopy.actions[tool].label : message}
                          </p>
                        ) : null}
                        <p role="status" className="text-sm text-[var(--color-fg-muted)]">
                          {status === 'sending'
                            ? assistantChat.progress || copy.loading
                            : status === 'pending'
                              ? 'This message is still processing. History updates automatically.'
                              : saved
                                ? 'The response did not finish. Your message is saved.'
                                : 'The response did not finish. Retry your message.'}
                        </p>
                        {status === 'sending' ? (
                          <div aria-hidden="true" className="space-y-2">
                            <Skeleton className="h-4 w-3/4" />
                            <Skeleton className="h-4 w-1/2" />
                          </div>
                        ) : null}
                        {saved &&
                        status !== 'pending' &&
                        status !== 'sending' &&
                        index === liveReplies.length - 1 ? (
                          <button
                            type="button"
                            disabled={busy}
                            className="min-h-11 px-3 underline"
                            onClick={() => {
                              const turn = conversations.turns[index]
                              if (turn && liveDraft.draft)
                                void conversations
                                  .send(turn.message, liveDraft.draft, {
                                    action: turn.action,
                                    tool: turn.tool,
                                    answer: turn.answer,
                                    language,
                                  })
                                  .catch(() => undefined)
                            }}
                          >
                            Retry saved message
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <div key={`${index}-${message}`} className="space-y-2">
                        {!greeting ? (
                          <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-[var(--color-info-bg)] px-4 py-2.5 text-sm leading-6 text-[var(--color-fg)]">
                            {tool
                              ? assistantToolsCopy(response.flow?.language ?? language).actions[
                                  tool
                                ].label
                              : message}
                          </div>
                        ) : null}
                        <div className="flex items-start gap-2.5">
                          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--color-primary)]/12">
                            <BrandMark className="h-2.5" />
                          </span>
                          <div className="min-w-0 max-w-[90%] space-y-2 rounded-2xl rounded-tl-md border border-[var(--color-border)] bg-[var(--color-surface)]/75 px-4 py-3 text-sm leading-6 text-[var(--color-fg)]">
                            <p>{response.reply}</p>
                            {response.student_context && (greeting || !response.flow) ? (
                              <p className="text-xs text-[var(--color-fg-muted)]">
                                {response.student_context.source === 'sdu'
                                  ? 'SDU'
                                  : response.student_context.source === 'fixture'
                                    ? 'Sample data'
                                    : 'BYTAN'}{' '}
                                ·{' '}
                                {response.student_context.program
                                  ? `${response.student_context.program} · `
                                  : ''}
                                {response.student_context.year
                                  ? `${response.student_context.year}${language === 'ru' ? '-й курс' : language === 'kk' ? '-курс' : ' year'} · `
                                  : ''}
                                {response.student_context.course_count}{' '}
                                {language === 'ru'
                                  ? 'курсов в каталоге'
                                  : language === 'kk'
                                    ? 'пән каталогта'
                                    : 'courses in catalog'}
                              </p>
                            ) : null}
                            {response.question &&
                            response.question.id !== currentQuestion?.id &&
                            conversations.turns.some(
                              (turn) =>
                                turn.answer?.question_id === response.question?.id &&
                                turn.status === 'completed',
                            ) ? (
                              <AssistantQuestionCard
                                question={response.question}
                                language={response.language ?? response.flow?.language ?? language}
                                busy={true}
                                answer={
                                  conversations.turns.find(
                                    (turn) =>
                                      turn.answer?.question_id === response.question?.id &&
                                      turn.status === 'completed',
                                  )?.answer ?? undefined
                                }
                                onAnswer={() => undefined}
                              />
                            ) : null}
                            {response.eligible !== undefined && response.eligible !== null ? (
                              <p className="font-medium">
                                Eligibility: {response.eligible ? 'Eligible' : 'Not eligible'}
                              </p>
                            ) : null}
                            {response.course_codes?.length ? (
                              <p>Courses: {response.course_codes.join(', ')}</p>
                            ) : null}
                            {response.sections?.length || response.section_details?.length ? (
                              <AssistantSections
                                response={response}
                                selected={liveDraft.draft?.sections}
                                busy={busy}
                                onSelect={
                                  usesSavedWorkspace
                                    ? (section) => void selectLiveSection(section)
                                    : undefined
                                }
                              />
                            ) : null}
                            {response.timetables ? (
                              <TimetableAlternatives
                                result={response.timetables}
                                busy={
                                  busy ||
                                  draftRevision !== liveDraft.draft?.revision ||
                                  (usesSavedWorkspace && index !== liveReplies.length - 1)
                                }
                                preferences={response.preferences ?? undefined}
                                onApply={(timetable, preferences) =>
                                  void applyLiveVariant(timetable, draftRevision, preferences)
                                }
                              />
                            ) : null}
                            {response.timetables && draftRevision !== liveDraft.draft?.revision ? (
                              <p className="text-xs">
                                The saved draft changed after this preview. Build alternatives again
                                before applying.
                              </p>
                            ) : null}
                            {response.preferences && !response.flow ? (
                              <DraftPreferences
                                preferences={response.preferences}
                                busy={
                                  busy ||
                                  draftRevision !== liveDraft.draft?.revision ||
                                  (usesSavedWorkspace && index !== liveReplies.length - 1)
                                }
                                onSave={(preferences) => {
                                  void liveDraft
                                    .ensureDraft()
                                    .then((draft) => liveDraft.save(draft, { preferences }))
                                    .catch(() => undefined)
                                }}
                              />
                            ) : null}
                            {response.conflicts?.conflicts?.map((conflict, index) => (
                              <p key={index} className="text-sm text-[var(--color-danger)]">
                                {conflict.first_section_id} / {conflict.second_section_id}:{' '}
                                {conflict.description}
                              </p>
                            ))}
                            {response.reasons?.length ? (
                              <ul className="list-inside list-disc text-xs text-[var(--color-fg-muted)]">
                                {response.reasons.map((reason, reasonIndex) => (
                                  <li key={`${reasonIndex}-${reason}`}>{reason}</li>
                                ))}
                              </ul>
                            ) : null}
                            <AssistantToolActivity
                              tools={response.tools_called}
                              language={response.language ?? response.flow?.language ?? language}
                            />
                          </div>
                        </div>
                      </div>
                    ),
                )}
                {assistantChat.isError ? (
                  <div
                    role="alert"
                    className="rounded-xl border border-[var(--color-danger)]/30 bg-[var(--color-danger-bg)]/60 p-3 text-sm"
                  >
                    <p>{assistantChat.error.message || 'Message could not be sent. Try again.'}</p>
                    <button
                      type="button"
                      disabled={busy}
                      className="mt-2 min-h-11 rounded-lg px-3 font-medium underline"
                      onClick={() => {
                        const request = assistantChat.variables
                        if (
                          request &&
                          typeof request !== 'string' &&
                          'conversationId' in request &&
                          liveDraft.draft
                        ) {
                          void conversations
                            .send(request.turn.message ?? '', liveDraft.draft, {
                              action: request.turn.action,
                              tool: request.turn.tool,
                              answer: request.turn.answer,
                              language: request.turn.language,
                            })
                            .then(() => {
                              if (
                                !request.turn.answer &&
                                (request.turn.action ?? 'message') === 'message'
                              )
                                setComposerText((current) =>
                                  current.trim() === request.turn.message ? '' : current,
                                )
                            })
                            .catch(() => undefined)
                        } else void submitLiveMessage(composerText)
                      }}
                    >
                      Retry
                    </button>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="shrink-0 p-3 pt-0">
              {/* Questions and tools share a scroll limit so the composer stays reachable on phones. */}
              <div className="max-h-[60vh] overflow-y-auto">
                {/* The key is not what keeps one question's answer out of the next one — the drafts
                  above are per question and per chat for that — it is what makes the next question
                  arrive as a new card: collapsed reset, entrance animation replayed. */}
                {usesSavedWorkspace && currentQuestion ? (
                  <div
                    className="mb-2 max-h-[60vh] overflow-y-auto"
                    key={`${conversations.activeId}-${currentQuestion.id}`}
                  >
                    <AssistantQuestionCard
                      question={currentQuestion}
                      language={language}
                      busy={busy}
                      draft={
                        questionDrafts[`${conversations.activeId}:${currentQuestion.id}`] ?? {
                          selected:
                            currentQuestion.stage === 'courses' &&
                            currentQuestion.purpose !== 'clarification'
                              ? (latestResponse?.flow?.selected_course_codes ?? [])
                              : [],
                          other: '',
                        }
                      }
                      onDraftChange={(update) => {
                        const key = `${conversations.activeId}:${currentQuestion.id}`
                        setQuestionDrafts((current) => ({
                          ...current,
                          [key]: update(
                            current[key] ?? {
                              selected:
                                currentQuestion.stage === 'courses' &&
                                currentQuestion.purpose !== 'clarification'
                                  ? (latestResponse?.flow?.selected_course_codes ?? [])
                                  : [],
                              other: '',
                            },
                          ),
                        }))
                      }}
                      onAnswer={(answer, summary) => void submitQuestion(answer, summary)}
                      onBack={
                        currentQuestion.stage === 'preferences' &&
                        currentQuestion.purpose !== 'clarification'
                          ? () => void revisitGuidedStep('change_courses')
                          : undefined
                      }
                    />
                  </div>
                ) : null}
                {openQuestionProps !== null ? (
                  // Capped and scrollable: a long question must never push the composer off a phone
                  // screen. 60vh leaves the input and one line of thread visible at 360px.
                  <div
                    key={openQuestionProps.question}
                    className="mb-2 max-h-[60vh] animate-ask overflow-y-auto"
                  >
                    <QuestionCard {...openQuestionProps} />
                  </div>
                ) : null}
                {usesSavedWorkspace && toolsOpen ? (
                  <AssistantToolActions
                    id="assistant-tools"
                    language={language}
                    disabledReason={toolsDisabledReason}
                    onRun={(tool) => void runTool(tool)}
                    onClose={closeTools}
                  />
                ) : null}
              </div>
              <form
                ref={composerFormRef}
                onSubmit={(event) => {
                  event.preventDefault()
                  void submitComposerMessage()
                }}
                className="flex items-center gap-2 rounded-[1.35rem] border border-white/60 bg-[var(--color-surface)]/80 p-2 shadow-[var(--shadow-md)] backdrop-blur-2xl"
                data-bi-layer="4"
                data-bi-dy="10"
              >
                {usesSavedWorkspace ? (
                  <Button
                    ref={toolsButtonRef}
                    variant="ghost"
                    aria-expanded={toolsOpen}
                    aria-controls="assistant-tools"
                    onClick={() => setToolsOpen((current) => !current)}
                    className="shrink-0 gap-1 px-2 text-xs"
                  >
                    <Wrench className="size-4" aria-hidden="true" />
                    {toolCopy.toggle}
                  </Button>
                ) : null}
                <label htmlFor="assistant-input" className="sr-only">
                  Ask BYTAN
                </label>
                <input
                  id="assistant-input"
                  name="assistant-input"
                  placeholder="Ask BYTAN…"
                  value={composerText}
                  onChange={(event) => setComposerText(event.currentTarget.value)}
                  disabled={assistantChat.isPending || conversations.emptyWorkspace}
                  className="h-10 min-w-0 flex-1 bg-transparent px-1 text-sm text-[var(--color-fg)] outline-none placeholder:text-[var(--color-fg-subtle)]"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  disabled={busy || conversations.emptyWorkspace || !composerText.trim()}
                  className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--color-primary)] text-[var(--color-primary-fg)] shadow-[var(--shadow-sm)] transition-transform active:scale-95"
                >
                  <Send className="size-4" aria-hidden="true" />
                </button>
              </form>
              {assistantChat.isPending || conversations.busy ? (
                <p
                  id="chat-switching-note"
                  role="status"
                  className="mt-2 text-center text-xs text-[var(--color-fg-muted)]"
                >
                  {assistantChat.isPending
                    ? 'Chat switching is disabled until the response arrives.'
                    : 'Updating saved chat. Controls will be available shortly.'}
                </p>
              ) : null}
              <p className="mt-2 text-center text-[10px] text-[var(--color-fg-subtle)]">
                BYTAN can make mistakes. Review your schedule before registration.
              </p>
              <p className="sr-only" aria-live="polite">
                {lastAnnouncement ||
                  (usesSavedWorkspace
                    ? 'Ask for course sections, save selections and check your BYTAN draft. Register manually in SDU.'
                    : '')}
              </p>
            </div>
          </section>

          {canvasOpen ? (
            <ScheduleCanvas
              sections={usesSavedWorkspace ? [] : activeSections}
              steps={
                usesSavedWorkspace
                  ? []
                  : [
                      { label: 'Required sections', done: allRequired },
                      { label: 'One elective', done: electiveSelected },
                      { label: 'Review timetable', done: allRequired && electiveSelected },
                    ]
              }
              expanded={canvasExpanded}
              arriving={arrivingPane === 'schedule'}
              onArrivalEnd={endArrival}
              headingRef={scheduleHeadingRef}
              onToggleExpand={() => setCanvasExpanded(!canvasExpanded)}
              onCollapse={() => showPane('chat')}
              note={scheduleNote}
              onNoteChange={setScheduleNote}
              source={isLiveSduAccount ? 'sdu_platform' : 'fixture'}
              liveSectionCount={liveDraft.draft?.section_ids.length}
            >
              {usesSavedWorkspace ? (
                <LiveCanvasBody
                  state={liveDraft}
                  note={liveNote}
                  onNoteChange={(value) =>
                    setLiveNotes((current) => ({ ...current, [liveContext]: value }))
                  }
                  onSendNote={() => void sendLiveNote()}
                  onChoose={() => {
                    showPane('chat')
                    if (currentQuestion?.stage !== 'courses')
                      void revisitGuidedStep('change_courses')
                  }}
                  guided={
                    latestResponse?.flow
                      ? { language, courseCodes: latestResponse.flow.selected_course_codes ?? [] }
                      : undefined
                  }
                  onChangeCourses={() => void revisitGuidedStep('change_courses')}
                  onChangePreferences={() => void revisitGuidedStep('change_preferences')}
                  previewPreferences={
                    currentPreview ? (latestTurn?.result?.preferences ?? undefined) : undefined
                  }
                  onReplace={(section) => {
                    showPane('chat')
                    void submitLiveMessage(`Show sections for ${section.course_code}`)
                  }}
                  onRemove={removeLiveSection}
                  onPreferences={(preferences) => {
                    if (liveDraft.draft)
                      void liveDraft.save(liveDraft.draft, { preferences }).catch(() => undefined)
                  }}
                  onApply={(timetable, preferences) =>
                    void applyLiveVariant(timetable, canvasPreviewRevision, preferences)
                  }
                  alternatives={canvasPreview}
                  chatBusy={assistantChat.isPending}
                />
              ) : null}
            </ScheduleCanvas>
          ) : null}
        </div>
      </div>
    </main>
  )
}
