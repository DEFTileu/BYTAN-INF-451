import {
  Check,
  ChevronDown,
  LogOut,
  Monitor,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  UserRound,
} from 'lucide-react'

import { useLocation } from 'react-router-dom'

import { Menu, MenuItem, MenuLabel, MenuSeparator, MenuSub } from '@/components/ui/Menu'
import { useTheme } from '@/hooks/useTheme'
import type { ThemePreference } from '@/lib/theme'
import { cn } from '@/lib/cn'
import { panelLink } from '@/routes/panelLink'

/** The trigger's chevron flips while the menu is open: it points at what closing will do. */
const CHEVRON = 'size-4 transition-transform duration-200 ease-fluid group-aria-expanded:rotate-180'

/** Order matters: the two explicit choices first, then the one that defers to the device. */
const THEME_CHOICES: ReadonlyArray<{
  value: ThemePreference
  label: string
  icon: typeof Sun
}> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

/**
 * The signed-in student's account menu — spec: docs/design/account-menu.md.
 *
 * One menu, two triggers: a navbar-style header button and the assistant sidebar's bottom row. Only
 * the sidebar one is used today. The content
 * is identical on both, because it is the same account; only the trigger and the anchoring differ.
 * It replaced `UserMenu`, which rendered the email and a logout button with no dropdown — true when
 * logout was the only thing to put in one, not true now that there are four items.
 *
 * It owns no data and no session: `email`/`createdAt` come from `useAuth()` at the call site and
 * logout stays in `useLogout`, so this renders a session it never mutates.
 *
 * `Profile` and `Settings` open the profile dialog on that tab, over the current screen — search-only
 * links, so the conversation underneath stays mounted (docs/design/student-profile.md).
 */
export function AccountMenu({
  email,
  displayName,
  createdAt,
  onLogout,
  isLoggingOut = false,
  trigger,
  collapsed = false,
  isAdmin = false,
}: {
  email: string
  /** Optional name returned by AccountRead; email remains the login identity. */
  displayName?: string
  /** `AccountRead.created_at`. The account creation timestamp. */
  createdAt: string
  onLogout: () => void
  isLoggingOut?: boolean
  trigger: 'navbar' | 'workspace'
  /** Workspace only: the sidebar is collapsed to its 68px rail, so the trigger is the avatar alone. */
  collapsed?: boolean
  isAdmin?: boolean
}) {
  const { preference, resolved, system, setPreference } = useTheme()
  // The screen's own query survives opening the profile dialog over it.
  const { search } = useLocation()
  const created = formatAccountDate(createdAt)
  const name = displayName?.trim() || undefined

  return (
    <Menu
      // The navbar trigger sits at the right edge; the workspace rail is at the left one.
      align={trigger === 'navbar' ? 'end' : 'start'}
      busy={isLoggingOut}
      // Two widths, one per surface (BYTAN-56, docs/design/account-menu.md). The workspace panel
      // has to fit *inside* the history rail it opens out of: the rail is 18rem and the trigger is
      // inset 13px (island border + the footer's `p-3`), leaving 262px of interior, so 16rem fits
      // with 6px to spare and 17rem does not fit at all. The navbar panel keeps 18rem — it hangs
      // off a header trigger with the whole page below it and nothing to overhang, and narrowing it
      // would only cost the email characters. A difference in anchoring context, so the existing
      // `trigger` variant carries it rather than a new prop.
      widthClassName={trigger === 'navbar' ? 'sm:w-72' : 'sm:w-64'}
      trigger={(props) =>
        trigger === 'navbar' ? (
          <button
            {...props}
            type="button"
            // Where the profile dialog returns focus when it closes (ProfileDialog).
            data-account-trigger=""
            // The email is in the name as well as on screen, so the 360px avatar-only trigger is
            // not a nameless icon and the name still contains its visible label (WCAG 2.5.3).
            aria-label={`Your account, ${email}`}
            className="group flex min-h-11 items-center gap-2 rounded-[var(--radius-sm)] px-1 text-sm hover:bg-[var(--color-surface-muted)] sm:min-h-0 sm:py-1"
          >
            <Avatar />
            {/* Dropped below `sm` exactly as `UserMenu` documented: at 360px the header has no room
                for both the nav and the email. It is not lost — it heads the panel. */}
            <span className="hidden max-w-[12rem] truncate text-[var(--color-fg-muted)] sm:inline">
              {email}
            </span>
            <ChevronDown
              className={cn(CHEVRON, 'hidden text-[var(--color-fg-muted)] sm:block')}
              aria-hidden="true"
            />
          </button>
        ) : (
          <button
            {...props}
            type="button"
            // Where the profile dialog returns focus when it closes (ProfileDialog).
            data-account-trigger=""
            aria-label={`Your account, ${email}`}
            className="group flex min-h-11 w-full items-center gap-3 rounded-xl px-1 text-left hover:bg-[var(--color-surface)]/70"
          >
            <Avatar />
            {collapsed ? null : (
              <>
                <span className="min-w-0 flex-1 text-sm">
                  <strong className="block font-medium">{name ?? 'Your account'}</strong>
                  {/* Was "Program, credits, transcript", which described the profile page rather
                      than this control. The identity belongs on the trigger now. */}
                  <span className="block truncate text-xs text-[var(--color-fg-muted)]">
                    {email}
                  </span>
                </span>
                <ChevronDown
                  className={cn(CHEVRON, 'shrink-0 text-[var(--color-fg-subtle)]')}
                  aria-hidden="true"
                />
              </>
            )}
          </button>
        )
      }
    >
      <MenuLabel>
        <Avatar className="mt-0.5" />
        <span className="min-w-0 flex-1">
          {name ? (
            <span className="block truncate text-sm font-medium text-[var(--color-fg)]">{name}</span>
          ) : null}
          <span className="block truncate text-sm font-medium text-[var(--color-fg)]">{email}</span>
          {created ? (
            <span className="block text-xs text-[var(--color-fg-muted)]">
              Account created {created}
            </span>
          ) : null}
        </span>
      </MenuLabel>

      <MenuItem icon={UserRound} label="Profile" to={panelLink(search, 'profile')} />

      <MenuItem icon={Settings} label="Settings" to={panelLink(search, 'settings')} />

      {isAdmin ? (
        <MenuItem icon={ShieldCheck} label="Admin" to={panelLink(search, 'admin')} />
      ) : null}

      {/* The icon is the theme on screen, not the preference: under `System` it has to track the
          device, or the trigger would claim a setting the page is not showing. */}
      <MenuSub icon={resolved === 'dark' ? Moon : Sun} label="Theme">
        {THEME_CHOICES.map((choice) => (
          <MenuItem
            key={choice.value}
            role="menuitemradio"
            icon={choice.icon}
            label={choice.label}
            checked={preference === choice.value}
            // Only `System` gets a second line, and only to say what picking it would give —
            // otherwise "System" tells the student nothing about what they are about to see. It
            // reports the *device*, not the screen: with Light chosen on a dark-set laptop the
            // screen is light while System would still mean dark, and describing the screen there
            // would misreport the option. It moves live if the OS theme flips with the menu open.
            reason={
              choice.value === 'system'
                ? `Follows your device · currently ${system === 'dark' ? 'dark' : 'light'}`
                : undefined
            }
            // Never colour or a tick alone: `aria-checked` carries it for assistive tech, and the
            // label is right beside the mark for everyone else.
            trailing={
              preference === choice.value ? (
                <Check className="size-4 text-[var(--color-primary)]" aria-hidden="true" />
              ) : undefined
            }
            onSelect={() => setPreference(choice.value)}
            // The menu stays open so the student sees the theme change under it and can correct a
            // mis-click without reopening. Picking a theme is not leaving for somewhere else.
            closeOnSelect={false}
            indented
          />
        ))}
      </MenuSub>

      <MenuSeparator />

      {/* Last, and behind a divider: it is destructive-adjacent, and the loudest control in an
          account menu is how a half-built timetable gets lost during a registration window.
          The menu stays open while the request runs — closing it would leave no feedback at all. */}
      <MenuItem
        icon={LogOut}
        label={isLoggingOut ? 'Logging out…' : 'Log out'}
        busy={isLoggingOut}
        onSelect={onLogout}
        closeOnSelect={false}
      />
    </Menu>
  )
}

/**
 * The same glyph on the same tinted circle as the assistant sidebar's row, so the trigger and the
 * panel's header read as one identity.
 *
 * A person glyph rather than a letter monogram: an initial derived from the email's local part
 * looks like a name, and BYTAN holds no name. No third-party avatar service either — that would
 * leak a hash of the email off-site on every page load (CLAUDE.md §11).
 */
function Avatar({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-full bg-[var(--color-primary)]/15',
        className,
      )}
    >
      <UserRound size={18} aria-hidden="true" />
    </span>
  )
}

/**
 * `created_at` → a readable date, or `null` when the value is not a date we can render.
 *
 * Explicit `en-GB` rather than the browser locale: BYTAN's UI copy is English, and a date that
 * changes shape per visitor is one more thing a screenshot in a bug report cannot be trusted on.
 */
function formatAccountDate(value: string): string | null {
  const time = Date.parse(value)
  if (Number.isNaN(time)) return null
  return new Date(time).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}
