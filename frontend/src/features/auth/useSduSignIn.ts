import { useMutation, useQueryClient } from '@tanstack/react-query'

import { ApiError, unwrap } from '@/api/client'
import {
  sduLogin,
  sduVerify,
  type AccountRead,
  type SduLoginRequest,
  type SduLoginResponse,
  type SduVerifyRequest,
} from '@/api/generated'
import { resetSession } from '@/features/auth/session'

/** Step 1. Resolves with `requires_2fa`, or with the account when no code was asked for. */
export function useSduLogin() {
  const queryClient = useQueryClient()

  return useMutation<SduLoginResponse, ApiError, SduLoginRequest>({
    mutationFn: (credentials) => unwrap(sduLogin({ body: credentials })),
    // Variables hold the password; do not keep the finished mutation around in the cache.
    gcTime: 0,
    onSuccess: (response) => {
      if (response.account) resetSession(queryClient, response.account)
    },
  })
}

/** Step 2. The portal needs the password again with the code, so the caller resends it. */
export function useSduVerify() {
  const queryClient = useQueryClient()

  return useMutation<AccountRead, ApiError, SduVerifyRequest>({
    mutationFn: (body) => unwrap(sduVerify({ body })),
    gcTime: 0,
    onSuccess: (account) => resetSession(queryClient, account),
  })
}
