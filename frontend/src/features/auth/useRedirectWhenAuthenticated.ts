import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '@/features/auth/useAuth'
import { resolveNextPath } from '@/lib/nextPath'
import { NEXT_PARAM } from '@/routes/paths'

/**
 * Leaves the login screen once the *session* is authenticated, not the instant a mutation
 * resolves: a mutation's own onSuccess fires before TanStack Query's cache notification reaches
 * the component, so navigating from there would race ahead of `isAuthenticated` and bounce back
 * to `/login` via `ProtectedRoute`. It also sends an already-signed-in visitor away from `/login`.
 */
export function useRedirectWhenAuthenticated() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { isAuthenticated } = useAuth()

  useEffect(() => {
    if (isAuthenticated) {
      navigate(resolveNextPath(searchParams.get(NEXT_PARAM)), { replace: true })
    }
  }, [isAuthenticated, navigate, searchParams])
}
