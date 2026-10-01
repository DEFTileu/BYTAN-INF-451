import {
  GraduationCap,
  IdCard,
  KeyRound,
  ShieldCheck,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useId, useRef, type KeyboardEvent } from 'react'

import { AccountSettings } from '@/features/account/AccountSettings'
import { AdminSettings } from '@/features/admin/AdminSettings'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { ProfileOverview } from '@/features/profile/ProfileOverview'
import { cn } from '@/lib/cn'

/** The dialog's panes: the read-only record first, then the three things a student can change, then
 *  the admin pane, which only an administrator is offered. */
export type ProfileTab = 'profile' | 'account' | 'password' | 'studies' | 'admin'

const TABS: { value: ProfileTab; label: string; icon: LucideIcon }[] = [
  { value: 'profile', label: 'Profile', icon: IdCard },
  { value: 'account', label: 'Account', icon: UserRound },
  { value: 'password', label: 'Password', icon: KeyRound },
  { value: 'studies', label: 'Studies', icon: GraduationCap },
  { value: 'admin', label: 'Admin', icon: ShieldCheck },
]

/** The keys that step through the tabs: both axes, because the list is vertical beside the pane
 *  and horizontal above it on a phone. */
const PREVIOUS = new Set(['ArrowUp', 'ArrowLeft'])
const NEXT = new Set(['ArrowDown', 'ArrowRight'])

/**
 * Whether a pointer event landed outside the dialog's box — on its backdrop. An event whose target
 * is inside the dialog never counts: a native popup (a `<select>` list, autofill) can extend past
 * the box and still report coordinates out there.
 */
function isOutside(dialog: HTMLElement, event: PointerEvent) {
  if (event.target instanceof Node && dialog.contains(event.target)) return false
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
 * A native `<dialog>` opened with `showModal()`, so focus containment, Escape and the inert
 * background come from the platform. Returning focus does not: the dialog is opened by a menu link
 * whose item has already unmounted (so the platform would restore to `<body>`), and it is closed by
 * unmounting, which skips the native close steps. So focus goes back to the account menu's trigger
 * — the control the student used to get here. Which pane is open is the caller's
 * state (the URL — see `ProfileDialogHost`), so a reload or the Back button lands in the same place.
 */
export function ProfileDialog({
  tab,
  isAdmin = false,
  onTabChange,
  onClose,
}: {
  tab: ProfileTab
  isAdmin?: boolean
  onTabChange: (tab: ProfileTab) => void
  onClose: () => void
}) {
  const tabs = isAdmin ? TABS : TABS.filter((item) => item.value !== 'admin')
  const ref = useRef<HTMLDialogElement>(null)
  const baseId = useId()
  const tabId = (value: ProfileTab) => `${baseId}-tab-${value}`
  const panelId = `${baseId}-panel`
  // The tab list is a column beside the pane from `sm` up and a row above it on a phone; the
  // announced orientation follows what is on screen. Both arrow axes work either way.
  const sideBySide = useMediaQuery('(min-width: 640px)')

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

  // Focus back to the account menu's trigger on the way out. Only on a real unmount: StrictMode's
  // simulated one leaves the dialog in the document, and moving focus then would pull it out of a
  // dialog that is staying open.
  useEffect(() => {
    const dialog = ref.current
    return () => {
      if (dialog?.isConnected) return
      document.querySelector<HTMLElement>('[data-account-trigger]')?.focus()
    }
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
    const index = tabs.findIndex((item) => item.value === tab)
    const next =
      event.key === 'Home'
        ? tabs[0]
        : event.key === 'End'
          ? tabs[tabs.length - 1]
          : step
            ? tabs[(index + step + tabs.length) % tabs.length]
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
        // `pr-11` on a phone: the tab row ends before the close button instead of scrolling under it.
        className="shrink-0 border-b border-[var(--color-border)] bg-[var(--color-surface-muted)]/45 pr-11 sm:flex sm:w-56 sm:flex-col sm:border-r sm:border-b-0 sm:pr-0"
      >
        {/* What this window is, not whose: no name or email here. It sits beside the Profile pane,
            which is the pseudonymous view of the transcript, and a name beside it would break
            that on a technicality (docs/design/account-settings.md, *New rule*). The account menu
            and the Account pane already say who is signed in. Not on a phone: the height goes to
            the pane. */}
        <p className="hidden px-5 pt-6 pb-3 text-xs font-medium tracking-wide text-[var(--color-fg-muted)] uppercase sm:block">
          Profile &amp; settings
        </p>

        <div
          role="tablist"
          aria-label="Profile sections"
          aria-orientation={sideBySide ? 'vertical' : 'horizontal'}
          onKeyDown={handleTabKeyDown}
          // A row of labels on a phone, icons dropped and padding trimmed so the tabs fit 360px
          // beside the close button. Narrower than that it scrolls sideways, without a scrollbar,
          // which would cost the row a line of height.
          className="flex overflow-x-auto px-1 py-2 [scrollbar-width:none] sm:flex-col sm:gap-1 sm:overflow-visible sm:px-2 sm:pt-0 sm:pb-2"
        >
          {tabs.map(({ value, label, icon: Icon }) => (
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
                'flex h-9 shrink-0 items-center gap-2.5 rounded-[var(--radius-md)] px-2 text-sm transition-colors duration-150 ease-fluid sm:px-3',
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
          {tab === 'profile' ? (
            <ProfileOverview />
          ) : tab === 'admin' ? (
            <AdminSettings />
          ) : (
            <AccountSettings pane={tab} />
          )}
        </div>
      </div>
    </dialog>
  )
}
