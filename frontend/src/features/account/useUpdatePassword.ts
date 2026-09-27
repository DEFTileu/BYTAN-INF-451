import { useMutation, useQueryClient } from '@tanstack/react-query'

import { ApiError, unwrap } from '@/api/client'
import { updateAccountPassword, type AccountPasswordUpdate } from '@/api/generated'
import { endSessionIfRejected } from '@/features/auth/session'

/**
 * Changes the password, confirmed with the current one (`PUT /account/password`, 204).
 *
 * Invalidates nothing: no cached read contains anything about a password, and the session cookie
 * carries only the account id, so the student stays signed in (docs/design/account-settings.md,
 * *Email and password: what happens to the session*).
 */
export function useUpdatePassword() {
  const queryClient = useQueryClient()

  return useMutation<unknown, ApiError, AccountPasswordUpdate>({
    mutationFn: (body) => unwrap(updateAccountPassword({ body })),
    onError: (error) => endSessionIfRejected(queryClient, error),
  })
}
