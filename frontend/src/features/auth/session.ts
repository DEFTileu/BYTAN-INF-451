import { useQuery, type QueryClient } from '@tanstack/react-query'

import { unwrap } from '@/api/client'
import { getCurrentAccount, type AccountRead } from '@/api/generated'
import { LOGIN_PATH, REASON_PARAM, SDU_SESSION_EXPIRED_REASON } from '@/routes/paths'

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

/**
 * Switch the cached session to `account` (`null` = signed out) and drop everything else cached.
 *
 * Every other query — the profile, the account's studies, the catalogue — was fetched *as* the
 * previous session, and several are per-account while keyed without the account. Kept across a
 * logout (an SPA navigation, no reload), the next student on a shared machine would be shown the
 * previous student's data, and a form seeded from it could save it into their own record. So a
 * session change starts from an empty cache.
 *
 * `removeQueries` with the account key excluded, not `clear()`: `AuthProvider` observes the account
 * query, and `clear()` can orphan that observer on a removed query, leaving it showing the old
 * session until something happens to re-render it.
 */
export function resetSession(queryClient: QueryClient, account: AccountRead | null) {
  const sessionKey = JSON.stringify(ACCOUNT_QUERY_KEY)
  queryClient.removeQueries({ predicate: (query) => JSON.stringify(query.queryKey) !== sessionKey })
  queryClient.setQueryData(ACCOUNT_QUERY_KEY, account)
}

/**
 * A request made as a session the server no longer accepts (`not_authenticated`): the session is
 * over, so treat it as a logout. `ProtectedRoute` then sends the student to
 * `/login?next=<where they were>`, instead of a form showing "Authentication required." for a
 * save that can never succeed until they log in again.
 */
export function endSessionIfRejected(queryClient: QueryClient, error: { code: string }) {
  if (error.code === 'not_authenticated') resetSession(queryClient, null)
}

/**
 * The portal session behind a request ended (`sdu_session_expired`), or the deployment stopped
 * serving SDU data under a signed-in student (`sdu_source_disabled`): send the student to the login
 * page with the reason, then end the session. Navigating first means `ProtectedRoute`'s own
 * redirect, which carries no reason, finds them already on `/login`.
 */
export function handleSduSessionExpired(
  navigate: (to: string, options: { replace: boolean }) => unknown,
  queryClient: QueryClient,
  reason: string = SDU_SESSION_EXPIRED_REASON,
) {
  void navigate(`${LOGIN_PATH}?${REASON_PARAM}=${reason}`, { replace: true })
  resetSession(queryClient, null)
}
