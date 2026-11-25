import { useEffect, useState, type ReactNode } from 'react'

import { BrandMark } from '@/components/ui/BrandMark'
import { Button, IconButton } from '@/components/ui/primitives'
import { Icon } from '@/components/icons/Icon'
import type { ChatSummary, Me } from '@/api/types'
import { AvatarButton, ProfileChip } from './ProfileChip'
import { ChatList } from './ChatList'
import { CHAT } from '@/features/chat/v2/strings'

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
  chats: ChatSummary[]
  activeId: string | undefined
  me: Me | null | undefined
  onNewChat: () => void
  onOpenChat: (id: string) => void
  onOpenProfile: () => void
  /** The v2 chat's strings in the student's language; English without the flag. */
  words?: typeof CHAT.en.sidebar
  /** Full width in px. */
  width?: number
  /** A drag is moving the width: follow the pointer instead of animating. */
  resizing?: boolean
  /** The drag handle, shown only while the sidebar is full. */
  resizer?: ReactNode
}

/** Desktop sidebar: full (256px by default) or a 72px rail. The width animates; the contents fade in. */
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
  words = CHAT.en.sidebar,
}: SidebarProps) {
  const [query, setQuery] = useState('')
  // Closing: the full contents fade out while the width shrinks, and the rail appears only once the
  // width has stopped. Swapping earlier makes the icons fall into a still-wide column; swapping while
  // the contents are visible makes them blink out at the end.
  const [railReady, setRailReady] = useState(collapsed)
  useEffect(() => {
    if (!collapsed) {
      setRailReady(false)
      return
    }
    const timer = window.setTimeout(() => setRailReady(true), 250)
    return () => window.clearTimeout(timer)
  }, [collapsed])
  const rail = collapsed && railReady
  const q = query.trim().toLowerCase()
  const shown = q ? chats.filter((c) => `${c.title} ${c.meta}`.toLowerCase().includes(q)) : chats

  return (
    <aside
      aria-label={words.chats}
      className="relative flex min-h-0 shrink-0 flex-col overflow-hidden border-r border-line bg-surface-2"
      style={{
        flexBasis: collapsed ? 72 : width,
        padding: collapsed ? '16px 14px' : '20px 16px',
        transition: resizing
          ? 'none'
          : 'flex-basis 250ms var(--ease-move), padding 250ms var(--ease-move)',
      }}
    >
      {rail ? (
        <div className="anim-fade flex min-h-0 flex-1 flex-col items-center gap-2">
          <IconButton
            label={words.expand}
            aria-expanded={false}
            onClick={onToggle}
            size={44}
            className="rounded-xl"
          >
            <BrandMark data-bi="tMark" className="h-7" />
          </IconButton>
          <span aria-hidden="true" className="my-1 h-px w-8 bg-line" />
          <IconButton
            label={words.newChat}
            onClick={onNewChat}
            className="rounded-xl bg-ink text-ink-fg hover:bg-ink hover:opacity-90 hover:text-ink-fg"
          >
            <Icon name="newChat" size={18} />
          </IconButton>
          <IconButton label={words.searchChats} onClick={onToggle} className="rounded-xl">
            <Icon name="search" size={18} />
          </IconButton>
          <IconButton label={words.recentChats} onClick={onToggle} className="rounded-xl">
            <Icon name="chats" size={18} />
          </IconButton>
          <IconButton
            label={words.expand}
            aria-expanded={false}
            onClick={onToggle}
            className="mt-0 rounded-xl"
          >
            <Icon name="panelOpen" size={18} />
          </IconButton>
          <AvatarButton me={me} onOpen={onOpenProfile} />
        </div>
      ) : (
        <div
          className={`flex min-h-0 shrink-0 flex-col gap-5 ${collapsed ? '' : 'anim-fade'}`}
          style={{
            width: width - 32,
            opacity: collapsed ? 0 : 1,
            pointerEvents: collapsed ? 'none' : undefined,
            transition: 'opacity 150ms var(--ease-out)',
          }}
        >
          <div className="flex items-center justify-between gap-2 pl-1">
            <span className="flex items-center gap-2">
              <BrandMark data-bi="tMark" className="h-[22px]" />
              <span data-bi="tWord" className="font-display text-xl font-medium">
                BYTAN
              </span>
            </span>
            <IconButton label={words.collapse} size={36} aria-expanded={true} onClick={onToggle}>
              <Icon name="panelClose" size={18} />
            </IconButton>
          </div>
          <Button variant="ink" size="lg" onClick={onNewChat} className="w-full">
            <Icon name="newChat" size={16} />
            {words.newChat}
          </Button>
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
      )}
      {!collapsed && resizer}
    </aside>
  )
}
