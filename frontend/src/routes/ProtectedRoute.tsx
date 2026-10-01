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
 *  - session check in flight → a skeleton shaped like the assistant (history rail + conversation),
 *    which is the full-viewport page at `/` — never a redirect that then bounces back once the
 *    session resolves;
 *  - resolved, no session → redirect to `/login?next=<here>`, so the student lands back where
 *    they were headed after logging in;
 *  - resolved, session present → render the protected tree (`<Outlet />`),
 *    plus the profile/settings/admin dialog, which opens over any protected screen from `?panel=`.
 */
export function ProtectedRoute() {
  const { isLoading, isAuthenticated } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="flex min-h-dvh gap-3 p-3" aria-busy="true" aria-label="Loading your session">
        <div className="hidden w-72 shrink-0 space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 lg:block">
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
        <div className="flex-1 space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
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
