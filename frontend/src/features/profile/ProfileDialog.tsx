import { GraduationCap, IdCard, KeyRound, UserRound, X, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, type KeyboardEvent } from 'react'

import { AccountSettings } from '@/features/account/AccountSettings'
import { useAuth } from '@/features/auth/useAuth'
import { ProfileOverview } from '@/features/profile/ProfileOverview'
import { cn } from '@/lib/cn'

/** The dialog's panes: the read-only record first, then the three things a student can change. */
export type ProfileTab = 'profile' | 'account' | 'password' | 'studies'

const TABS: { value: ProfileTab; label: string; icon: LucideIcon }[] = [
  { value: 'profile', label: 'Profile', icon: IdCard },
  { value: 'account', label: 'Account', icon: UserRound },
  { value: 'password', label: 'Password', icon: KeyRound },
  { value: 'studies', label: 'Studies', icon: GraduationCap },
]

/** The keys that step through the tabs: both axes, because the list is vertical beside the pane
 *  and horizontal above it on a phone. */
const PREVIOUS = new Set(['ArrowUp', 'ArrowLeft'])
const NEXT = new Set(['ArrowDown', 'ArrowRight'])

/** Whether a pointer event landed outside the dialog's box — on its backdrop. */
function isOutside(dialog: HTMLElement, event: PointerEvent) {
  const box = dialog.getBoundingClientRect()
  return (
    event.clientX < box.left ||
    event.clientX > box.right ||
    event.clientY < box.top ||
    event.clientY > box.bottom
  )
}

/**
 * Profile and account settings, over the current screen rather than instead of it.
 *
 * Both used to be routes of their own (`/profile`, `/settings`), and leaving `/assistant` unmounted
 * the conversation: every answer, picked section and message was gone on the way back. A dialog
 * keeps the chat mounted underneath. Theme and logout stay in the account menu.
 *
 * Laid out as a settings window rather than a long form: navigation down the side (a row of tabs
 * across the top on a phone) and one pane at a time, at a fixed height — so switching panes swaps
 * the content without the window jumping in size under the pointer.
 *
 * A native `<dialog>` opened with `showModal()`, so focus containment, Escape, the inert background
 * and returning focus to the opener all come from the platform. Which pane is open is the caller's
 * state (the URL — see `ProfileDialogHost`), so a reload or the Back button lands in the same place.
 */
export function ProfileDialog({
  tab,
  onTabChange,
  onClose,
}: {
  tab: ProfileTab
  onTabChange: (tab: ProfileTab) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const baseId = useId()
  const tabId = (value: ProfileTab) => `${baseId}-tab-${value}`
  const panelId = `${baseId}-panel`
  const { account } = useAuth()
  const name = [account?.first_name, account?.last_name].filter(Boolean).join(' ')

  // Always the latest `onClose`, so the document listeners below attach once.
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  // Synchronising with the DOM's top layer — the one thing `open` as a prop cannot do modally.
  // No `close()` cleanup: unmounting removes the element from the top layer anyway, and `close()`
  // queues a `close` event that, under StrictMode's re-run, would shut the remounted dialog.
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  // Backdrop dismissal by geometry, on the document — not an `onClick` checking
  // `event.target === dialog`. Which element a press on `::backdrop` is reported against is not
  // something every engine agrees on, and in the embedded WebKit view the dialog never closed.
  // Both ends of the press must be outside the box, so a text selection dragged past the edge does
  // not close it; pointer events only, so a keyboard-activated button can never read as outside.
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    let pressedOutside = false
    function handleDown(event: PointerEvent) {
      pressedOutside = dialog !== null && isOutside(dialog, event)
    }
    function handleUp(event: PointerEvent) {
      if (pressedOutside && dialog && isOutside(dialog, event)) onCloseRef.current()
      pressedOutside = false
    }
    document.addEventListener('pointerdown', handleDown, true)
    document.addEventListener('pointerup', handleUp, true)
    return () => {
      document.removeEventListener('pointerdown', handleDown, true)
      document.removeEventListener('pointerup', handleUp, true)
    }
  }, [])

  // Arrow keys move between tabs, per the WAI-ARIA tabs pattern; Tab then goes into the pane.
  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = PREVIOUS.has(event.key) ? -1 : NEXT.has(event.key) ? 1 : 0
    const index = TABS.findIndex((item) => item.value === tab)
    const next =
      event.key === 'Home'
        ? TABS[0]
        : event.key === 'End'
          ? TABS[TABS.length - 1]
          : step
            ? TABS[(index + step + TABS.length) % TABS.length]
            : undefined
    if (!next) return
    event.preventDefault()
    onTabChange(next.value)
    document.getElementById(tabId(next.value))?.focus()
  }

  return (
    <dialog
      ref={ref}
      aria-label="Your profile and settings"
      // Escape fires `cancel`, then `close`; both paths end here so the URL is the single truth.
      onClose={onClose}
      className={cn(
        // 48rem: a side column plus a pane wide enough for the name form's two fields in a row.
        'm-auto w-[calc(100%-2rem)] max-w-3xl overflow-hidden p-0',
        // One fixed height for every pane, so switching never resizes the window. 2rem keeps a
        // visible gutter of backdrop on a phone, so it still reads as a layer.
        'h-[min(40rem,calc(100dvh-2rem))] rounded-[var(--radius-lg)] border border-[var(--color-border)]',
        'bg-[var(--color-surface)] text-[var(--color-fg)] shadow-[var(--shadow-md)]',
        'open:flex open:animate-land open:flex-col sm:open:flex-row',
        'backdrop:bg-[var(--color-brand-panel)]/40 backdrop:animate-veil',
      )}
    >
      {/* On the dialog, not the pane: on a phone it sits at the end of the tab row (which keeps
          room for it), beside the pane it would otherwise cover. */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="absolute top-2 right-2 z-10 grid size-9 place-items-center rounded-[var(--radius-md)] text-[var(--color-fg-muted)] transition-colors duration-150 ease-fluid hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-fg)]"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
      <nav
        aria-label="Profile and settings"
        // `pr-12` on a phone: the tab row ends before the close button instead of scrolling under it.
        className="shrink-0 border-b border-[var(--color-border)] bg-[var(--color-surface-muted)]/45 pr-12 sm:flex sm:w-56 sm:flex-col sm:border-r sm:border-b-0 sm:pr-0"
      >
        {/* Whose account this is — the reason anyone opens a profile. Beside the panes, above
            none of them, so it never scrolls away. Not on a phone: the height goes to the pane. */}
        <div className="hidden items-center gap-3 px-4 pt-5 pb-4 sm:flex">
          <span
            className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--color-primary)]/15"
            aria-hidden="true"
          >
            <UserRound className="size-4.5" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{name || 'Your account'}</span>
            <span className="block truncate text-xs text-[var(--color-fg-muted)]">
              {account?.email}
            </span>
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Profile sections"
          aria-orientation="vertical"
          onKeyDown={handleTabKeyDown}
          // A row of labels on a phone (icons dropped so all four fit 360px beside the close
          // button); it can still scroll sideways, without a scrollbar, on anything narrower.
          className="flex gap-0.5 overflow-x-auto p-2 [scrollbar-width:none] sm:flex-col sm:gap-1 sm:overflow-visible sm:px-2 sm:pt-0 sm:pb-2"
        >
          {TABS.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              id={tabId(value)}
              type="button"
              role="tab"
              aria-selected={tab === value}
              aria-controls={panelId}
              tabIndex={tab === value ? 0 : -1}
              onClick={() => onTabChange(value)}
              className={cn(
                'flex h-9 shrink-0 items-center gap-2.5 rounded-[var(--radius-md)] px-2.5 text-sm transition-colors duration-150 ease-fluid sm:px-3',
                tab === value
                  ? 'bg-[var(--color-surface)] font-medium text-[var(--color-fg)] shadow-[var(--shadow-sm)]'
                  : 'text-[var(--color-fg-muted)] hover:bg-[var(--color-surface)]/60 hover:text-[var(--color-fg)]',
              )}
            >
              <Icon
                className={cn(
                  'hidden size-4 shrink-0 sm:block',
                  tab === value ? 'text-[var(--color-primary)]' : 'text-[var(--color-fg-subtle)]',
                )}
                aria-hidden="true"
              />
              {label}
            </button>
          ))}
        </div>
      </nav>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div
          // Keyed by pane: a fresh scroll position per pane, and the entrance plays on each switch.
          key={tab}
          id={panelId}
          role="tabpanel"
          aria-labelledby={tabId(tab)}
          className="min-h-0 flex-1 animate-option overflow-y-auto px-5 pt-5 pb-6 sm:px-10 sm:pt-8 sm:pb-8"
        >
          {tab === 'profile' ? <ProfileOverview /> : <AccountSettings pane={tab} />}
        </div>
      </div>
    </dialog>
  )
}
