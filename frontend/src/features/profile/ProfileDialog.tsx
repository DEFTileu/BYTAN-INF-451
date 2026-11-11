import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { useNavigate } from 'react-router-dom'

import { useProfile, useSignOut } from '@/api/queries'
import { Icon } from '@/components/icons/Icon'
import { Button, IconButton } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

import { AccountPanel, ProfileOverview, StudiesForm, TranscriptPanel } from './ProfilePanels'

export type ProfileTab = 'profile' | 'transcript' | 'account' | 'studies'

const TABS: { id: ProfileTab; label: string }[] = [
  { id: 'profile', label: 'Profile' },
  { id: 'transcript', label: 'Transcript' },
  { id: 'account', label: 'Account' },
  { id: 'studies', label: 'Studies' },
]
// Phone has no Studies tab; its Account tab carries the Studies fields instead.
const PHONE_TABS = TABS.filter((tab) => tab.id !== 'studies')

const DESKTOP_QUERY = '(min-width: 768px)'
const FOCUSABLE =
  'button:not(:disabled):not([tabindex="-1"]), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)'

/**
 * Opens with `initialTab` each time it is shown. A 760px dialog from 768px up, a full-screen sheet
 * below: two layouts, not one box stretched.
 */
export function ProfileDialog({
  open,
  onClose,
  initialTab = 'profile',
}: {
  open: boolean
  onClose: () => void
  initialTab?: ProfileTab
}) {
  if (!open) return null
  return <ProfileDialogBody initialTab={initialTab} onClose={onClose} />
}

function ProfileDialogBody({
  initialTab,
  onClose,
}: {
  initialTab: ProfileTab
  onClose: () => void
}) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const desktop = useIsDesktop()
  const tabs = desktop ? TABS : PHONE_TABS
  const [requested, setTab] = useState<ProfileTab>(initialTab)
  const tab = tabs.some((item) => item.id === requested) ? requested : 'account'

  const profile = useProfile()
  const signOut = useSignOut()
  const navigate = useNavigate()

  // Focus returns to whatever opened the dialog (the profile chip or avatar) when it unmounts.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialogRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus()
    return () => opener?.focus()
  }, [])

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      onClose()
    } else if (event.key === 'Tab' && dialogRef.current) {
      keepFocusInside(event, dialogRef.current)
    }
  }

  function handleSignOut() {
    signOut.mutate(undefined, {
      onSuccess: () => {
        onClose()
        navigate('/')
      },
    })
  }

  const data = profile.data
  const tablist = <TabRail items={tabs} active={tab} onSelect={setTab} vertical={desktop} />
  const panel = (
    <div
      role="tabpanel"
      id="profile-panel"
      aria-labelledby={`profile-tab-${tab}`}
      className={cn(
        'flex min-h-0 flex-1 flex-col gap-5 overflow-auto',
        desktop ? 'pt-5' : 'px-4 pt-4 pb-5',
      )}
    >
      {signOut.isError && (
        <p role="alert" className="text-[13px] text-danger-ink">
          Could not sign out. Try again.
        </p>
      )}
      {profile.isPending && <p className="text-fg-muted">Loading your profile…</p>}
      {profile.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-[14px] text-danger-ink">
          Your profile could not be loaded.
          <Button size="sm" onClick={() => void profile.refetch()}>
            Try again
          </Button>
        </div>
      )}
      {data && tab === 'profile' && <ProfileOverview profile={data} />}
      {data && tab === 'transcript' && <TranscriptPanel profile={data} />}
      {data && tab === 'account' && (
        <AccountPanel
          me={data.me}
          showStudies={!desktop}
          onSignOut={desktop ? undefined : handleSignOut}
          signingOut={signOut.isPending}
        />
      )}
      {data && tab === 'studies' && <StudiesForm me={data.me} />}
    </div>
  )

  return (
    <div className="fixed inset-0 z-50">
      {desktop && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-black/30 anim-fade"
          onClick={onClose}
        />
      )}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        className={cn(
          'absolute flex overflow-hidden bg-surface',
          desktop
            ? 'top-20 left-1/2 -ml-[380px] h-[620px] w-[760px] max-h-[calc(100vh-40px)] max-w-[calc(100vw-32px)] rounded-[20px] shadow-[0_24px_64px_rgba(23,20,31,0.18)] anim-dialog'
            : 'inset-0 flex-col anim-sheet',
        )}
      >
        {desktop ? (
          <>
            <div className="flex w-[200px] shrink-0 flex-col gap-1 border-r border-line-2 bg-surface-2 px-3 py-5">
              <h2 id={titleId} className="mb-3 px-3 font-display text-[18px] font-medium">
                Your profile
              </h2>
              {tablist}
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signOut.isPending}
                className="press mt-auto flex h-10 items-center gap-2 rounded-[10px] px-3 text-[14px] text-danger-ink hover:bg-danger-bg disabled:opacity-50"
              >
                <Icon name="signOut" size={16} />
                Sign out
              </button>
            </div>
            <div className="flex min-w-0 flex-1 flex-col px-7 py-6">
              <div className="-mt-2 -mr-3 flex justify-end">
                <IconButton label="Close" size={40} onClick={onClose}>
                  <Icon name="close" size={18} />
                </IconButton>
              </div>
              {panel}
            </div>
          </>
        ) : (
          <>
            <header className="flex items-center gap-1 p-2">
              <IconButton label="Back" size={40} onClick={onClose}>
                <Icon name="back" size={20} />
              </IconButton>
              <h2 id={titleId} className="font-display text-[18px] font-medium">
                Your profile
              </h2>
            </header>
            <div className="px-4">{tablist}</div>
            {panel}
          </>
        )}
      </div>
    </div>
  )
}

function TabRail({
  items,
  active,
  onSelect,
  vertical,
}: {
  items: { id: ProfileTab; label: string }[]
  active: ProfileTab
  onSelect: (tab: ProfileTab) => void
  vertical: boolean
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const index = Math.max(
    0,
    items.findIndex((item) => item.id === active),
  )
  const last = items.length - 1

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    let next = -1
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight')
      next = index === last ? 0 : index + 1
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft')
      next = index === 0 ? last : index - 1
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = last
    const target = items[next]
    if (!target) return
    event.preventDefault()
    onSelect(target.id)
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus()
  }

  // One highlight that slides between tabs, rather than a background on each tab.
  const pillStyle = vertical
    ? { height: 40, transform: `translateY(${index * 44}px)` }
    : { width: `calc((100% - 8px) / ${items.length})`, transform: `translateX(${index * 100}%)` }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label="Profile sections"
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      onKeyDown={onKeyDown}
      className={cn('relative flex', vertical ? 'flex-col gap-1' : 'rounded-xl bg-muted p-1')}
    >
      <span
        aria-hidden="true"
        className={cn(
          'slide absolute',
          vertical
            ? 'inset-x-0 top-0 rounded-[10px] bg-line-2'
            : 'top-1 bottom-1 left-1 rounded-lg bg-surface shadow-[0_1px_2px_rgba(23,20,31,0.08)]',
        )}
        style={pillStyle}
      />
      {items.map((item) => {
        const on = item.id === active
        return (
          <button
            key={item.id}
            id={`profile-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls="profile-panel"
            tabIndex={on ? 0 : -1}
            onClick={() => onSelect(item.id)}
            className={cn(
              'press relative focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              vertical
                ? 'h-10 rounded-[10px] px-3 text-left text-[14px]'
                : 'flex h-9 flex-1 items-center justify-center rounded-lg px-3 text-[13px] font-medium',
              on ? 'font-medium text-fg' : 'text-fg-muted hover:text-fg',
            )}
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}

/** Wraps Tab and Shift+Tab inside the dialog, so the page behind it is not reachable by keyboard. */
function keepFocusInside(event: ReactKeyboardEvent<HTMLDivElement>, root: HTMLElement) {
  const items = root.querySelectorAll<HTMLElement>(FOCUSABLE)
  const first = items[0]
  const last = items[items.length - 1]
  if (!first || !last) return
  const active = document.activeElement
  if (event.shiftKey && active === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}

function useIsDesktop(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window.matchMedia !== 'function') return () => {}
      const query = window.matchMedia(DESKTOP_QUERY)
      query.addEventListener('change', onChange)
      return () => query.removeEventListener('change', onChange)
    },
    () => typeof window.matchMedia === 'function' && window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  )
}
