import { CalendarDays, PanelLeftClose, PanelLeftOpen, RotateCcw } from 'lucide-react'
import type { RefObject } from 'react'

import type { AccountRead } from '@/api/generated'
import { AccountMenu } from '@/components/AccountMenu'
import { BrandMark } from '@/components/ui/BrandMark'
import { cn } from '@/lib/cn'

export function PlannerNavigation({
  account,
  open,
  navigationRef,
  onToggle,
  onReset,
  onLogout,
  loggingOut,
}: {
  account: AccountRead
  open: boolean
  navigationRef: RefObject<HTMLElement | null>
  onToggle: () => void
  onReset: () => void
  onLogout: () => void
  loggingOut: boolean
}) {
  return (
    <aside
      ref={navigationRef}
      id="workspace-navigation"
      aria-label="Workspace navigation"
      className="workspace-island history-island"
    >
      <div className="flex h-16 shrink-0 items-center gap-2 px-3">
        <button
          type="button"
          aria-label={open ? 'Collapse navigation' : 'Expand navigation'}
          aria-expanded={open}
          onClick={onToggle}
          className="workspace-icon shrink-0"
        >
          {open ? (
            <PanelLeftClose size={20} aria-hidden="true" />
          ) : (
            <PanelLeftOpen size={20} aria-hidden="true" />
          )}
        </button>
        {open ? (
          <span className="flex items-center gap-2 font-semibold">
            <BrandMark />
            BYTAN
          </span>
        ) : null}
      </div>
      <nav className="flex-1 space-y-2 px-3 py-2" aria-label="Planner controls">
        <p
          className={cn(
            'flex min-h-11 items-center gap-2 text-sm font-medium',
            !open && 'justify-center',
          )}
        >
          <CalendarDays size={18} aria-hidden="true" />
          {open ? <span>Registration planner</span> : null}
        </p>
        <button
          type="button"
          onClick={onReset}
          aria-label="Reset plan"
          className={cn(
            'flex min-h-11 w-full items-center gap-2 rounded-[var(--radius-md)] px-2 text-sm hover:bg-[var(--color-surface-muted)]',
            !open && 'justify-center',
          )}
        >
          <RotateCcw size={18} aria-hidden="true" />
          {open ? <span>Reset plan</span> : null}
        </button>
      </nav>
      <div className="relative border-t border-[var(--color-border)] p-3">
        <AccountMenu
          trigger="workspace"
          collapsed={!open}
          email={account.email}
          createdAt={account.created_at}
          isAdmin={account.is_admin}
          onLogout={onLogout}
          isLoggingOut={loggingOut}
        />
      </div>
    </aside>
  )
}
