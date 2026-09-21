import { Button } from '@/components/ui/Button'

/**
 * The authenticated identity + logout control in `AppLayout`'s header
 * (docs/design/auth-register-login.md §1.7).
 *
 * Deliberately no dropdown — logout is the only thing to put in one today, and a dropdown would
 * be scope invented ahead of need.
 */
export function UserMenu({
  email,
  onLogout,
  isLoggingOut,
}: {
  email: string
  onLogout: () => void
  isLoggingOut?: boolean
}) {
  return (
    <div className="flex items-center gap-3">
      {/* Dropped below `sm` per §6.4 mobile: the row has no room for both nav and the email at
          360px, and the email is not critical information to keep visible at the smallest width. */}
      <span
        className="hidden max-w-[12rem] truncate text-sm text-[var(--color-fg-muted)] sm:inline"
        title={email}
      >
        {email}
      </span>
      <Button variant="ghost" size="sm" onClick={onLogout} isLoading={isLoggingOut}>
        {isLoggingOut ? 'Logging out…' : 'Log out'}
      </Button>
    </div>
  )
}
