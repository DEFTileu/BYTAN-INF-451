import { useQuery } from '@tanstack/react-query'

import { unwrap } from '@/api/client'
import { getCurrentAccount, type AccountRead } from '@/api/generated'

/**
 * Query key for the resolved session's account.
 *
 * `useLogin` and `useLogout` (in this same directory) write to this key directly so the app
 * shell updates the moment a login/logout call settles, instead of waiting on a second
 * `getCurrentAccount` round trip.
 */
export const ACCOUNT_QUERY_KEY = ['auth', 'account'] as const

/**
 * Resolves "is there a session" once, on mount, and whenever `ACCOUNT_QUERY_KEY` is written to.
 *
 * A 401 here is the ordinary logged-out case (docs/design/auth-register-login.md §3, "Session
 * persistence"), not a failure to surface — `retry: false` keeps TanStack Query from retrying a
 * missing/expired cookie (it will not start existing on retry) and from producing a burst of
 * `/auth/me` requests on every mount.
 */
export function useAccountQuery() {
  return useQuery<AccountRead>({
    queryKey: ACCOUNT_QUERY_KEY,
    queryFn: () => unwrap(getCurrentAccount()),
    retry: false,
    staleTime: Infinity,
  })
}
