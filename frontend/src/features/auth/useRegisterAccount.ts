import { useMutation, useQueryClient } from '@tanstack/react-query'

import { ApiError, unwrap } from '@/api/client'
import { registerAccount, type AccountRead, type RegisterRequest } from '@/api/generated'
import { resetSession } from '@/features/auth/session'

/**
 * Creates a BYTAN account. The 201 already carries the session cookie, so the response is the
 * signed-in account: it goes straight into the session cache and no login call follows.
 */
export function useRegisterAccount() {
  const queryClient = useQueryClient()

  return useMutation<AccountRead, ApiError, RegisterRequest>({
    mutationFn: (body) => unwrap(registerAccount({ body })),
    onSuccess: (account) => resetSession(queryClient, account),
  })
}
