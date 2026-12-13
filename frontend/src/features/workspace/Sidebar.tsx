import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { BrandMark } from '@/components/ui/BrandMark'
import { Button, IconButton } from '@/components/ui/primitives'
import { Icon } from '@/components/icons/Icon'
import type { ChatSummary, Me } from '@/api/types'
import { AvatarButton, ProfileChip } from './ProfileChip'
import { ChatList } from './ChatList'
import { CHAT } from '@/features/chat/v2/strings'
import { cn } from '@/lib/cn'

const RAIL_WIDTH = 72

type FocusTarget = 'toggle' | 'search' | 'recent'

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
  chats: ChatSummary[]
  activeId: string | undefined
  me: Me | null | undefined
  onNewChat: () => void
  onOpenChat: (id: string) => void
  onOpenProfile: () => void
  onTour: () => void
  /** The v2 chat's strings in the student's language; English without the flag. */
  words?: typeof CHAT.en.sidebar
  /** Full width in px. */
  width?: number
  /** A drag is moving the width: follow the pointer instead of animating. */
  resizing?: boolean
  /** The drag handle, shown only while the sidebar is full. */
  resizer?: ReactNode
}

/** Desktop sidebar: full (256px by default) or a 72px rail. */
export function Sidebar({
  collapsed,
  width = 256,
  resizing = false,
  resizer,
  onToggle,
  chats,
  activeId,
  me,
  onNewChat,
  onOpenChat,
  onOpenProfile,
  onTour,
  words = CHAT.en.sidebar,
}: SidebarProps) {
  const [query, setQuery] = useState('')
  const [keyboardToggle, setKeyboardToggle] = useState(false)
  const sidebar = useRef<HTMLElement>(null)
  const pendingFocus = useRef<FocusTarget | null>(null)
  const q = query.trim().toLowerCase()
  const shown = q ? chats.filter((c) => `${c.title} ${c.meta}`.toLowerCase().includes(q)) : chats

  function toggleFromButton(event: MouseEvent<HTMLButtonElement>, target: FocusTarget = 'toggle') {
    // Keyboard and assistive-technology activation have no pointer click count.
    const keyboard = event.detail === 0
    pendingFocus.current = keyboard ? target : null
    // The focus destination must already be visible when the layout effect hands off focus.
    setKeyboardToggle(keyboard)
    onToggle()
  }

  useLayoutEffect(() => {
    const focus = pendingFocus.current
    const pane = sidebar.current
    pendingFocus.current = null
    if (!focus || !pane) return

    const target =
      focus === 'toggle'
        ? pane.querySelector<HTMLElement>(`button[aria-expanded="${!collapsed}"]`)
        : ((focus === 'recent' ? pane.querySelector<HTMLElement>('nav button') : null) ??
          pane.querySelector<HTMLElement>('input[type="search"]'))
    target?.focus({ preventScroll: focus !== 'recent' })
  }, [collapsed])

  return (
    <aside
      ref={sidebar}
      aria-label={words.chats}
      className="relative flex min-h-0 min-w-0 shrink-0 flex-col overflow-clip border-r border-line bg-surface-2"
      style={{
        flexBasis: collapsed ? RAIL_WIDTH : width,
        transition: resizing || keyboardToggle ? 'none' : 'flex-basis 250ms var(--ease-move)',
      }}
    >
      {/* The rail stays at its final position while the sidebar clips the two fading layouts. */}
      <div
        inert={!collapsed}
        aria-hidden={!collapsed}
        className={cn(
          'absolute inset-y-0 left-0 z-10 flex flex-col items-center gap-2 pt-4 pb-5',
          !keyboardToggle && 'transition-opacity duration-150 ease-out',
          collapsed ? 'opacity-100' : 'opacity-0',
        )}
        style={{ width: RAIL_WIDTH - 1 }}
      >
        <IconButton
          label={words.expand}
          aria-expanded={false}
          onClick={toggleFromButton}
          size={44}
          className="rounded-xl"
        >
          <BrandMark data-bi={collapsed ? 'tMark' : undefined} className="h-7" />
        </IconButton>
        <span aria-hidden="true" className="my-1 h-px w-8 bg-line" />
        <IconButton
          label={words.newChat}
          data-tour="new-chat"
          onClick={onNewChat}
          className="rounded-xl bg-ink text-ink-fg hover:bg-ink hover:opacity-90 hover:text-ink-fg"
        >
          <Icon name="newChat" size={18} />
        </IconButton>
        <IconButton
          label={words.searchChats}
          onClick={(event) => toggleFromButton(event, 'search')}
          className="rounded-xl"
        >
          <Icon name="search" size={18} />
        </IconButton>
        <IconButton
          label={words.recentChats}
          data-tour="chats"
          onClick={(event) => toggleFromButton(event, 'recent')}
          className="rounded-xl"
        >
          <Icon name="chats" size={18} />
        </IconButton>
        <Link
          to="/catalog"
          data-tour="catalog"
          aria-label={words.catalog}
          title={words.catalog}
          className="press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-fg-muted hover:bg-muted hover:text-fg"
        >
          <Icon name="cap" size={18} />
        </Link>
        <IconButton label={words.tour} data-tour="tour" onClick={onTour} className="rounded-xl">
          <Icon name="help" size={18} />
        </IconButton>
        <IconButton
          label={words.expand}
          aria-expanded={false}
          onClick={toggleFromButton}
          className="mt-0 rounded-xl"
        >
          <Icon name="panelOpen" size={18} />
        </IconButton>
        <AvatarButton me={me} onOpen={onOpenProfile} />
      </div>
      <div
        inert={collapsed}
        aria-hidden={collapsed}
        onFocusCapture={(event) => {
          // Tab can enter before a pointer-triggered expansion has finished.
          if (event.target.matches(':focus-visible')) setKeyboardToggle(true)
        }}
        className={cn(
          'flex min-h-0 flex-1 flex-col gap-5 px-4 py-5',
          !keyboardToggle && 'transition-opacity duration-150 ease-out',
          collapsed ? 'opacity-0' : 'opacity-100',
        )}
        style={{ width: width - 1 }}
      >
        <div className="flex items-center justify-between gap-2 pl-1">
          <span className="flex items-center gap-2">
            <BrandMark data-bi={collapsed ? undefined : 'tMark'} className="h-[22px]" />
            <span
              data-bi={collapsed ? undefined : 'tWord'}
              className="font-display text-xl font-medium"
            >
              BYTAN
            </span>
          </span>
          <IconButton
            label={words.collapse}
            size={36}
            aria-expanded={true}
            onClick={toggleFromButton}
          >
            <Icon name="panelClose" size={18} />
          </IconButton>
        </div>
        <Button variant="ink" size="lg" data-tour="new-chat" onClick={onNewChat} className="w-full">
          <Icon name="newChat" size={16} />
          {words.newChat}
        </Button>
        <div className="-my-2 flex flex-col">
          <Link
            to="/catalog"
            data-tour="catalog"
            className="press flex h-10 items-center gap-2.5 rounded-[10px] px-3 font-medium text-fg-2 hover:bg-muted hover:text-fg"
          >
            <Icon name="cap" size={16} />
            {words.catalog}
          </Link>
          <button
            type="button"
            data-tour="tour"
            onClick={onTour}
            className="press flex h-10 cursor-pointer items-center gap-2.5 rounded-[10px] px-3 font-medium text-fg-2 hover:bg-muted hover:text-fg"
          >
            <Icon name="help" size={16} />
            {words.tour}
          </button>
        </div>
        <label className="relative flex h-10 items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-fg-subtle focus-within:border-accent-soft">
          <Icon name="search" size={16} />
          <span className="sr-only">{words.searchChats}</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={words.search}
            className="w-full bg-transparent text-fg outline-none placeholder:text-fg-subtle"
          />
        </label>
        <ChatList
          chats={shown}
          activeId={activeId}
          onOpen={onOpenChat}
          emptyText={q ? words.noMatch : words.empty}
          words={words}
        />
        <div className="mt-auto">
          <ProfileChip me={me} onOpen={onOpenProfile} />
        </div>
      </div>
      {!collapsed && resizer}
    </aside>
  )
}
