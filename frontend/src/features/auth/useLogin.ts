import { useMutation, useQueryClient } from '@tanstack/react-query'

import { ApiError, unwrap } from '@/api/client'
import { login, type AccountRead, type LoginRequest } from '@/api/generated'
import { resetSession } from '@/features/auth/session'

/**
 * Authenticates with an email and password and starts a session.
 *
 * On success the account is written directly into the shared `ACCOUNT_QUERY_KEY` cache — the
 * response body IS the freshly-resolved session, so the app shell can render as authenticated
 * immediately rather than waiting on a second `getCurrentAccount` round trip.
 */
export function useLogin() {
  const queryClient = useQueryClient()

  return useMutation<AccountRead, ApiError, LoginRequest>({
    mutationFn: (credentials) => unwrap(login({ body: credentials })),
    onSuccess: (account) => {
      // A new session starts from an empty cache, even without a logout before it (an expired
      // session on a shared machine) — see `resetSession`.
      resetSession(queryClient, account)
    },
  })
}
