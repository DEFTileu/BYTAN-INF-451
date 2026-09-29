import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { Skeleton } from '@/components/ui/Skeleton'
import { useAuth } from '@/features/auth/useAuth'
import { ProfileDialogHost } from '@/features/profile/ProfileDialogHost'
import { LOGIN_PATH, NEXT_PARAM } from '@/routes/paths'

/**
 * Gates every authenticated route behind a resolved session
 * (docs/design/auth-register-login.md §6.3).
 *
 * Three states:
 *  - session check in flight → a full app-shell skeleton (header + content) — never a flash of
 *    either header, and never a redirect that then bounces back once the session resolves;
 *  - resolved, no session → redirect to `/login?next=<here>`, so the student lands back where
 *    they were headed after logging in;
 *  - resolved, session present → render the protected tree (`<Outlet />`, typically `AppLayout`),
 *    plus the profile/settings dialog, which opens over any protected screen from `?panel=`.
 */
export function ProtectedRoute() {
  const { isLoading, isAuthenticated } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="min-h-dvh">
        <div className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
          <div className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-3">
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-8 w-32" />
          </div>
        </div>
        <div
          className="mx-auto max-w-5xl space-y-3 px-4 py-6"
          aria-busy="true"
          aria-label="Loading your session"
        >
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    )
  }

  if (!isAuthenticated) {
    const next = `${location.pathname}${location.search}`
    return <Navigate to={`${LOGIN_PATH}?${NEXT_PARAM}=${encodeURIComponent(next)}`} replace />
  }

  return (
    <>
      <Outlet />
      <ProfileDialogHost />
    </>
  )
}
