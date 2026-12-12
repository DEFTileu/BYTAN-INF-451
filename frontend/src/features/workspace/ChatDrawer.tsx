import { useEffect } from 'react'
import { Link } from 'react-router-dom'

import { Button, IconButton } from '@/components/ui/primitives'
import { BrandMark } from '@/components/ui/BrandMark'
import { Icon } from '@/components/icons/Icon'
import type { ChatSummary, Me } from '@/api/types'
import { ChatList } from './ChatList'
import { CHAT } from '@/features/chat/v2/strings'
import { ProfileChip } from './ProfileChip'

interface ChatDrawerProps {
  open: boolean
  onClose: () => void
  chats: ChatSummary[]
  activeId: string | undefined
  me: Me | null | undefined
  onNewChat: () => void
  onOpenChat: (id: string) => void
  onOpenProfile: () => void
  onTour: () => void
  words?: typeof CHAT.en.sidebar
}

/** Phone chat list: a left sheet over a veil. Escape and the veil close it. */
export function ChatDrawer({
  open,
  onClose,
  chats,
  activeId,
  me,
  onNewChat,
  onOpenChat,
  onOpenProfile,
  onTour,
  words = CHAT.en.sidebar,
}: ChatDrawerProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-40">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="anim-fade absolute inset-0 bg-brand/25"
      />
      <nav
        aria-label={words.chats}
        className="anim-drawer absolute inset-y-0 left-0 flex w-[min(312px,88vw)] flex-col gap-4 bg-surface-2 p-4 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2">
            <BrandMark data-bi="tMark" className="h-5" />
            <span data-bi="tWord" className="font-display text-[19px] font-medium">
              BYTAN
            </span>
          </span>
          <IconButton label={words.closeChats} autoFocus onClick={onClose}>
            <Icon name="close" size={18} />
          </IconButton>
        </div>
        <Button variant="ink" size="lg" className="w-full" onClick={onNewChat}>
          <Icon name="newChat" size={16} />
          {words.newChat}
        </Button>
        <div className="-my-1 flex flex-col">
          <Link
            to="/catalog"
            className="press flex h-11 items-center gap-2.5 rounded-[10px] px-3 font-medium text-fg-2 hover:bg-muted hover:text-fg"
          >
            <Icon name="cap" size={16} />
            {words.catalog}
          </Link>
          <button
            type="button"
            onClick={onTour}
            className="press flex h-11 cursor-pointer items-center gap-2.5 rounded-[10px] px-3 font-medium text-fg-2 hover:bg-muted hover:text-fg"
          >
            <Icon name="help" size={16} />
            {words.tour}
          </button>
        </div>
        <ChatList
          chats={chats}
          activeId={activeId}
          onOpen={onOpenChat}
          emptyText={words.empty}
          words={words}
        />
        <div className="mt-auto">
          <ProfileChip me={me} onOpen={onOpenProfile} />
        </div>
      </nav>
    </div>
  )
}
