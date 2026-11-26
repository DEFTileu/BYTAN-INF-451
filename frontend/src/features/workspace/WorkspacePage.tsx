import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'

import {
  useChat,
  useChats,
  useCourses,
  useCreateChat,
  useProfile,
  useSavePlan,
} from '@/api/queries'
import type { SendMessage } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { IconButton, Segmented } from '@/components/ui/primitives'
import { ResizeHandle } from '@/components/ui/ResizeHandle'
import { useAuth } from '@/features/auth/useAuth'
import { ChatView } from '@/features/chat/ChatView'
import { ChatViewV2 } from '@/features/chat/v2/ChatViewV2'
import { CHAT } from '@/features/chat/v2/strings'
import { useChatStream } from '@/features/chat/useChatStream'
import { usePaneWidth } from './usePaneWidth'
import { splitIssues, termLabel } from '@/features/plan/format'
import { STRINGS } from '@/features/plan/strings'
import { PlanPaneContainer } from '@/features/plan/PlanPaneContainer'
import { ProfileDialog } from '@/features/profile/ProfileDialog'
import { TimetablePane } from '@/features/timetable/TimetablePane'
import type { TimetableStatus } from '@/features/timetable/types'
import { cn } from '@/lib/cn'
import { chatPath } from '@/routes/paths'
import { ChatDrawer } from './ChatDrawer'
import { ConversationHeader } from './ConversationHeader'
import { creditsOf, latestCards, paneStatus, variantCodes } from './paneState'
import { Sidebar } from './Sidebar'
import { useMediaQuery } from './useMediaQuery'
import { usePlannerV2, type FirstTurn } from './usePlannerV2'
import { useSidebarCollapsed } from './useSidebarCollapsed'

type MobileTab = 'chat' | 'timetable'

const STATUS_DOT: Record<TimetableStatus, string> = {
  building: 'bg-accent',
  conflict: 'bg-danger',
  missing_data: 'bg-warning',
  ready: 'bg-success',
  empty: '',
}

export function WorkspacePage() {
  // Read per render, not at import, so a test can switch the flag.
  const plannerV2 = import.meta.env.VITE_PLANNER_V2 === 'true'
  const { chatId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const desktop = useMediaQuery('(min-width: 1024px)')
  const { account } = useAuth()
  const profile = useProfile()
  const catalog = useCourses()
  const chats = useChats()
  const chat = useChat(chatId)
  const { live, streaming, send, retry, stop } = useChatStream(chatId)
  const createChat = useCreateChat()
  const savePlan = useSavePlan(chatId ?? '')
  const [collapsed, toggleCollapsed] = useSidebarCollapsed()
  const left = usePaneWidth('bytan.sidebarWidth', 256, 200, 420)
  const right = usePaneWidth('bytan.planWidth', 580, 340, 900)
  const [dragging, setDragging] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [mobileTab, setMobileTab] = useState<MobileTab>('chat')
  // A pick belongs to one chat: variant ids are not unique across chats.
  const [picked, setPicked] = useState<{ chatId: string | undefined; id: string } | null>(null)

  // v2: what the empty screen started (text or a button) waits in router state until the new chat has
  // been greeted. Every hook below is inert while the flag is off.
  const first = plannerV2 ? (location.state as { first?: FirstTurn } | null)?.first : undefined
  const planner = usePlannerV2({
    enabled: plannerV2,
    chatId,
    language: (account ?? profile.data?.me)?.language,
    first,
    onFirstTaken: useCallback(
      () => navigate(location.pathname, { replace: true, state: null }),
      [navigate, location.pathname],
    ),
    onShowPlan: useCallback(() => {
      if (!desktop) setMobileTab('timetable')
    }, [desktop]),
  })

  // The empty state creates a chat, then lands on it with the first message in router state.
  // Sent once: StrictMode runs this effect twice.
  const sentFirst = useRef(false)
  useEffect(() => {
    const first = (location.state as { firstMessage?: string } | null)?.firstMessage
    if (!first || !chatId || sentFirst.current) return
    sentFirst.current = true
    send({ text: first })
    navigate(location.pathname, { replace: true, state: null })
  }, [chatId, location.state, location.pathname, navigate, send])

  const me = account ?? profile.data?.me
  const plan = profile.data?.study_plan ?? []
  const courses = catalog.data ?? []
  const limit = me?.credit_limit ?? 0
  const messages = chat.data?.messages ?? []
  // Only a turn still streaming shows its own variants and cards; after an error the pane shows
  // what is persisted, since the live ones were never saved.
  const current = live?.status === 'streaming' ? live : null
  const variants = current?.variants ?? chat.data?.variants ?? []
  const saved = chat.data?.saved ?? null
  const pickedId = picked && picked.chatId === chatId ? picked.id : null
  const shown = variants.find((v) => v.id === pickedId) ?? saved?.variant ?? variants[0] ?? null
  const shownCredits = shown ? creditsOf(variantCodes(shown), courses) : 0
  const cards = latestCards(messages, current?.cards ?? null)
  const status = paneStatus({
    building:
      current?.tools.some((t) => t.name === 'build_timetable' && t.status === 'running') ?? false,
    conflicts: shown?.conflicts.length ?? 0,
    missingData: cards.some((c) => c.kind === 'missing_data'),
    variants: variants.length,
  })
  const planCredits = creditsOf(plan, courses)

  const v2 = CHAT[planner.lang]
  const words = plannerV2 ? v2.sidebar : CHAT.en.sidebar
  // The server names a v2 chat after its first turn; until then it is still "New chat" in the data.
  const v2Title =
    chat.data?.title && chat.data.title !== 'New chat' ? chat.data.title : v2.header.newChat
  const title = plannerV2
    ? chatId
      ? v2Title
      : v2.header.newChat
    : chatId
      ? (chat.data?.title ?? 'New chat')
      : 'New chat'
  const subtitle = plannerV2
    ? planner.streaming
      ? v2.header.answering
      : planner.view
        ? termLabel(planner.view.term, STRINGS[planner.lang])
        : v2.header.noTerm
    : !chatId
      ? [me?.program, me?.year ? `year ${me.year}` : ''].filter(Boolean).join(' · ')
      : streaming
        ? 'Answering…'
        : saved
          ? 'Variant saved'
          : variants.length
            ? `${variants.length} variants`
            : 'Ask about your plan'

  const startChat = (text: string) =>
    createChat.mutate(undefined, {
      onSuccess: (c) => navigate(chatPath(c.id), { state: { firstMessage: text } }),
    })
  const sendOrStart = (payload: SendMessage) => {
    if (chatId) send(payload)
    else startChat(payload.text)
  }
  const startChatV2 = (turn: FirstTurn) =>
    createChat.mutate(undefined, {
      onSuccess: (c) => navigate(chatPath(c.id), { state: { first: turn } }),
    })
  const goNew = () => navigate('/')
  const openChat = (id: string) => {
    setDrawerOpen(false)
    navigate(chatPath(id))
  }

  const pane = plannerV2 ? (
    <PlanPaneContainer compact={!desktop} planTerm={planner.planTerm} jump={planner.jumping} />
  ) : (
    <TimetablePane
      compact={!desktop}
      status={status}
      variants={variants}
      saved={saved}
      activeVariantId={shown?.id ?? null}
      onSelectVariant={(id) => setPicked({ chatId, id })}
      onSave={(id) => savePlan.mutate(id)}
      // A streaming or failed turn may show variants that are not persisted, so no save then.
      saving={savePlan.isPending}
      saveDisabled={streaming || live?.status === 'error'}
      courses={courses}
      plan={plan}
    />
  )
  const conversation = plannerV2 ? (
    <ChatViewV2
      messages={planner.messages}
      live={planner.live}
      streaming={!!planner.streaming}
      changes={planner.changes}
      lang={planner.lang}
      view={planner.view}
      ready={!!planner.planTerm.term}
      onSendText={(text) => (chatId ? planner.send({ text }) : startChatV2({ text }))}
      onAction={(action, said) =>
        chatId ? planner.send({ action }, said) : startChatV2({ action, said })
      }
      onStep={(step, said) =>
        chatId
          ? planner.send({ action: { question_id: 'next_step', option_ids: [step] } }, said)
          : startChatV2({ action: { question_id: 'next_step', option_ids: [step] }, said })
      }
      onStop={planner.stop}
      onRetry={planner.retry}
      onJump={planner.jump}
    />
  ) : (
    <ChatView
      messages={messages}
      live={live}
      streaming={streaming}
      plan={plan}
      limit={limit}
      courses={plan.length}
      credits={planCredits}
      onSuggest={(text) => sendOrStart({ text })}
      onSend={sendOrStart}
      onStop={stop}
      onRetry={retry}
    />
  )

  const demoNotice = me?.source === 'email' && (
    <p className="border-b border-line bg-bg px-4 py-2 text-xs text-fg-muted">
      Demo data · You are planning with sample courses and student profile data.
    </p>
  )

  const profileDialog = <ProfileDialog open={profileOpen} onClose={() => setProfileOpen(false)} />
  const openProfile = () => setProfileOpen(true)

  if (desktop) {
    return (
      <div className="flex h-dvh min-w-0 bg-surface-2 text-fg">
        <Sidebar
          collapsed={collapsed}
          onToggle={toggleCollapsed}
          chats={chats.data ?? []}
          activeId={chatId}
          me={me}
          onNewChat={goNew}
          onOpenChat={openChat}
          onOpenProfile={openProfile}
          words={words}
          width={left.width}
          resizing={dragging}
          resizer={
            <ResizeHandle
              edge="right"
              width={left.width}
              min={left.min}
              max={left.max}
              label={words.resizeChats}
              onChange={left.set}
              onReset={left.reset}
              onDragChange={setDragging}
            />
          }
        />
        <main className="flex min-w-0 flex-col bg-surface" style={{ flex: '999 1 520px' }}>
          <ConversationHeader
            title={title}
            subtitle={subtitle}
            credits={shownCredits}
            limit={limit}
            showCredits={!plannerV2}
          />
          {demoNotice}
          {conversation}
        </main>
        <div
          className="relative flex min-h-0 min-w-0 flex-col border-l border-line bg-surface-2"
          style={{ flex: `0 1 ${right.width}px` }}
        >
          <ResizeHandle
            edge="left"
            width={right.width}
            min={right.min}
            max={right.max}
            label={words.resizePlan}
            onChange={right.set}
            onReset={right.reset}
            onDragChange={setDragging}
          />
          <div className="min-h-0 flex-1 overflow-y-auto">{pane}</div>
        </div>
        {profileDialog}
      </div>
    )
  }

  const over = limit > 0 && shownCredits > limit
  const issues = splitIssues(planner.view?.issues ?? [])
  const openItems = issues.blocking.length + issues.warnings.length
  return (
    <div className="flex h-dvh flex-col bg-surface text-fg">
      <header className="flex items-center gap-2 px-2 pt-2 pb-1">
        <IconButton label={words.openChats} onClick={() => setDrawerOpen(true)}>
          <Icon name="menu" size={20} />
        </IconButton>
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="truncate font-display text-[17px] leading-snug font-medium">{title}</h1>
          {!plannerV2 && (
            <span className={cn('text-xs', over ? 'text-danger' : 'text-fg-muted')}>
              {shownCredits} / {limit} credits
            </span>
          )}
        </div>
        <IconButton label={words.newChat} onClick={goNew}>
          <Icon name="newChat" size={20} />
        </IconButton>
      </header>
      {demoNotice}
      <div className="px-4 pt-1 pb-2">
        <Segmented<MobileTab>
          role="tablist"
          label={plannerV2 ? v2.tabs.label : 'View'}
          height={36}
          value={mobileTab}
          onChange={setMobileTab}
          items={[
            { id: 'chat', label: plannerV2 ? v2.tabs.chat : 'Chat' },
            {
              id: 'timetable',
              label: plannerV2 ? (
                <span className="flex items-center gap-1.5">
                  {v2.tabs.plan}
                  {openItems > 0 && (
                    <>
                      <span aria-hidden="true" className="text-[11px] text-warning">
                        ·{openItems}
                      </span>
                      <span className="sr-only">{v2.tabs.open(openItems)}</span>
                    </>
                  )}
                </span>
              ) : (
                <span className="flex items-center gap-1.5">
                  Timetable
                  <span
                    aria-hidden="true"
                    className={cn('h-1.5 w-1.5 rounded-full', STATUS_DOT[status])}
                  />
                </span>
              ),
            },
          ]}
        />
      </div>
      {mobileTab === 'chat' ? (
        conversation
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">{pane}</div>
      )}
      <ChatDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        chats={chats.data ?? []}
        activeId={chatId}
        me={me}
        onNewChat={() => {
          setDrawerOpen(false)
          goNew()
        }}
        onOpenChat={openChat}
        onOpenProfile={() => {
          setDrawerOpen(false)
          openProfile()
        }}
        words={words}
      />
      {profileDialog}
    </div>
  )
}
