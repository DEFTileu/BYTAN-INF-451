import { cn } from '@/lib/cn'
import type { ChatSummary } from '@/api/types'

export function ChatList({
  chats,
  activeId,
  onOpen,
  emptyText,
}: {
  chats: ChatSummary[]
  activeId: string | undefined
  onOpen: (id: string) => void
  emptyText: string
}) {
  return (
    <nav aria-label="Recent chats" className="flex min-h-0 flex-col gap-1 overflow-y-auto">
      <span className="px-3 pb-1 text-[13px] font-medium text-fg-subtle">Recent</span>
      {chats.length === 0 && <span className="px-3 text-[13px] text-fg-muted">{emptyText}</span>}
      {chats.map((c) => {
        const current = c.id === activeId
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onOpen(c.id)}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'press flex flex-col items-start rounded-[10px] px-3 py-2 text-left hover:bg-muted',
              current && 'bg-muted',
            )}
          >
            <span className="w-full truncate font-medium">{c.title}</span>
            {c.meta && <span className="w-full truncate text-xs text-fg-muted">{c.meta}</span>}
          </button>
        )
      })}
    </nav>
  )
}
