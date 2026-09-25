import { Check, ChevronDown, LogOut, Moon, Settings, Sun, UserRound } from 'lucide-react'

import { Menu, MenuItem, MenuLabel, MenuSeparator, MenuSub } from '@/components/ui/Menu'
import { useEffectiveColorScheme } from '@/hooks/useEffectiveColorScheme'
import { cn } from '@/lib/cn'
import { PROFILE_PATH } from '@/routes/paths'

const THEME_UNAVAILABLE = 'Not available yet — BYTAN follows your device setting'

/**
 * The signed-in student's account menu — spec: docs/design/account-menu.md.
 *
 * One menu, two triggers: `AppLayout`'s navbar and the assistant sidebar's bottom row. The content
 * is identical on both, because it is the same account; only the trigger and the anchoring differ.
 * It replaced `UserMenu`, which rendered the email and a logout button with no dropdown — true when
 * logout was the only thing to put in one, not true now that there are four items.
 *
 * It owns no data and no session: `email`/`createdAt` come from `useAuth()` at the call site and
 * logout stays in `useLogout`, so this renders a session it never mutates.
 *
 * `Settings` and the `Theme` options are honest about being empty rather than absent —
 * see the spec for why a row that says why beats a row that silently does nothing.
 */
export function AccountMenu({
  email,
  createdAt,
  onLogout,
  isLoggingOut = false,
  trigger,
  collapsed = false,
}: {
  email: string
  /** `AccountRead.created_at`. The only other real identity field BYTAN holds. */
  createdAt: string
  onLogout: () => void
  isLoggingOut?: boolean
  trigger: 'navbar' | 'workspace'
  /** Workspace only: the sidebar is collapsed to its 68px rail, so the trigger is the avatar alone. */
  collapsed?: boolean
}) {
  const scheme = useEffectiveColorScheme()
  const created = formatAccountDate(createdAt)

  return (
    <Menu
      // The navbar trigger sits at the right edge; the workspace rail is at the left one.
      align={trigger === 'navbar' ? 'end' : 'start'}
      busy={isLoggingOut}
      trigger={(props) =>
        trigger === 'navbar' ? (
          <button
            {...props}
            type="button"
            // The email is in the name as well as on screen, so the 360px avatar-only trigger is
            // not a nameless icon and the name still contains its visible label (WCAG 2.5.3).
            aria-label={`Your account, ${email}`}
            className="flex min-h-11 items-center gap-2 rounded-[var(--radius-sm)] px-1 text-sm hover:bg-[var(--color-surface-muted)] sm:min-h-0 sm:py-1"
          >
            <Avatar />
            {/* Dropped below `sm` exactly as `UserMenu` documented: at 360px the header has no room
                for both the nav and the email. It is not lost — it heads the panel. */}
            <span className="hidden max-w-[12rem] truncate text-[var(--color-fg-muted)] sm:inline">
              {email}
            </span>
            <ChevronDown
              className="hidden size-4 text-[var(--color-fg-muted)] sm:block"
              aria-hidden="true"
            />
          </button>
        ) : (
          <button
            {...props}
            type="button"
            aria-label={`Your account, ${email}`}
            className="flex min-h-11 w-full items-center gap-3 rounded-xl px-1 text-left hover:bg-[var(--color-surface)]/70"
          >
            <Avatar />
            {collapsed ? null : (
              <>
                <span className="min-w-0 flex-1 text-sm">
                  <strong className="block font-medium">Your account</strong>
                  {/* Was "Program, credits, transcript", which described the profile page rather
                      than this control. The identity belongs on the trigger now. */}
                  <span className="block truncate text-xs text-[var(--color-fg-muted)]">
                    {email}
                  </span>
                </span>
                <ChevronDown
                  className="size-4 shrink-0 text-[var(--color-fg-subtle)]"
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
          {/* The email is the whole reason this menu gets opened: confirming the session is yours
              before trusting a verdict. There is no display name in `AccountRead` to put above it. */}
          <span className="block truncate text-sm font-medium text-[var(--color-fg)]">{email}</span>
          {created ? (
            <span className="block text-xs text-[var(--color-fg-muted)]">
              Account created {created}
            </span>
          ) : null}
        </span>
      </MenuLabel>

      <MenuItem icon={UserRound} label="Profile" to={PROFILE_PATH} />

      {/* Kept, disabled, with the reason in text and its full height — so the menu does not visibly
          restructure the day a settings screen arrives. */}
      <MenuItem icon={Settings} label="Settings" disabled reason="No settings to change yet" />

      <MenuSub icon={scheme === 'dark' ? Moon : Sun} label="Theme">
        <MenuItem
          role="menuitemradio"
          checked
          label="Following your device"
          // A fact about the browser, not a stored preference — and it moves if the student flips
          // their OS theme with the menu open.
          reason={`Currently: ${scheme === 'dark' ? 'Dark' : 'Light'}`}
          // The check mark sits beside the words, never carrying the meaning on its own.
          trailing={<Check className="size-4 text-[var(--color-primary)]" aria-hidden="true" />}
          closeOnSelect={false}
          indented
        />
        <MenuSeparator />
        {/* Nothing in the app can change the theme yet, so these do not silently no-op: the failure
            this avoids is a student picking Light, seeing nothing, and deciding BYTAN is broken. */}
        <MenuItem
          role="menuitemradio"
          checked={false}
          disabled
          label="Light"
          reason={THEME_UNAVAILABLE}
          indented
        />
        <MenuItem
          role="menuitemradio"
          checked={false}
          disabled
          label="Dark"
          reason={THEME_UNAVAILABLE}
          indented
        />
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
