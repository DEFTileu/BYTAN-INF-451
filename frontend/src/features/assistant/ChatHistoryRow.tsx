import { useEffect, useRef, useState, type FormEvent } from 'react'
import { MessageSquare, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'

import { Menu, MenuItem } from '@/components/ui/Menu'
import { cn } from '@/lib/cn'
import { ApiError } from '@/api/client'

export function ChatHistoryRow({
  id,
  title,
  active,
  collapsed,
  disabled,
  describedBy,
  onSelect,
  onRename,
  onDelete,
}: {
  id: string
  title: string
  active: boolean
  collapsed: boolean
  disabled: boolean
  describedBy?: string
  onSelect: () => void
  onRename: (title: string) => Promise<void>
  onDelete: () => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(title)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editing) inputRef.current?.focus()
  }, [editing])

  function startRename() {
    setDraft(title)
    setError('')
    setEditing(true)
  }

  async function submitRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = draft.trim()
    if (!next || next.length > 100) {
      setError('Use 1 to 100 characters for the chat name.')
      return
    }
    if (next === title) {
      setEditing(false)
      return
    }
    try {
      await onRename(next)
      setEditing(false)
      setError('')
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 409
          ? 'This chat changed elsewhere. The latest version is loaded; try saving again.'
          : 'Could not rename this chat. Try again.',
      )
    }
  }

  return (
    <div className="mb-1">
      {editing ? (
        <form onSubmit={(event) => void submitRename(event)} className="space-y-1">
          <label className="sr-only" htmlFor={`rename-${id}`}>
            Rename {title}
          </label>
          <input
            ref={inputRef}
            id={`rename-${id}`}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => {
              if (!draft.trim() || draft.trim().length > 100)
                setError('Use 1 to 100 characters for the chat name.')
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setEditing(false)
                setError('')
              }
            }}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `rename-error-${id}` : undefined}
            className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-sm text-[var(--color-fg)]"
          />
          <div className="flex gap-2">
            <button type="submit" disabled={disabled} className="min-h-11 px-2 text-sm underline">
              Save
            </button>
            <button
              type="button"
              className="min-h-11 px-2 text-sm underline"
              onClick={() => {
                setEditing(false)
                setError('')
              }}
            >
              Cancel
            </button>
          </div>
          {error ? (
            <p
              id={`rename-error-${id}`}
              role="alert"
              className="text-xs text-[var(--color-danger)]"
            >
              {error}
            </p>
          ) : null}
        </form>
      ) : (
        <div
          className={cn(
            'flex min-w-0 items-center rounded-[var(--radius-md)] border border-transparent',
            active && 'border-[var(--color-primary)]/40 bg-[var(--color-primary)]/10 font-medium',
          )}
        >
          {!collapsed ? (
            <button
              type="button"
              aria-label={title}
              title={title}
              aria-current={active ? 'page' : undefined}
              onClick={onSelect}
              disabled={disabled}
              aria-describedby={describedBy}
              className={cn(
                'flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-[var(--radius-md)] border border-transparent px-2 text-left text-sm hover:bg-[var(--color-surface-muted)]',
              )}
            >
              <MessageSquare size={16} className="shrink-0" aria-hidden="true" />
              {!collapsed && <span className="truncate">{title}</span>}
              {active && <span className="sr-only">Current chat</span>}
            </button>
          ) : null}
          <Menu
            align="end"
            widthClassName="sm:w-44"
            trigger={(props) => (
              <button
                type="button"
                {...props}
                aria-label={collapsed ? title : `More options for ${title}`}
                title={collapsed ? title : `More options for ${title}`}
                aria-current={collapsed && active ? 'page' : undefined}
                aria-describedby={collapsed ? describedBy : undefined}
                disabled={disabled}
                className="grid size-11 shrink-0 place-items-center rounded-[var(--radius-md)] text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-fg)]"
              >
                {collapsed ? (
                  <MessageSquare size={16} aria-hidden="true" />
                ) : (
                  <MoreHorizontal size={18} aria-hidden="true" />
                )}
              </button>
            )}
          >
            {collapsed ? (
              <MenuItem icon={MessageSquare} label="Open chat" onSelect={onSelect} />
            ) : null}
            <MenuItem icon={Pencil} label="Rename" onSelect={startRename} />
            <MenuItem
              icon={Trash2}
              label="Delete"
              onSelect={() => {
                void onDelete().catch(() => setError('Could not delete this chat. Try again.'))
              }}
            />
          </Menu>
        </div>
      )}
      {!editing && error ? (
        <p role="alert" className="px-2 text-xs text-[var(--color-danger)]">
          {error}
        </p>
      ) : null}
    </div>
  )
}
