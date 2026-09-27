import { useMutation, useQueryClient } from '@tanstack/react-query'

import { ApiError, unwrap } from '@/api/client'
import { updateAccountEmail, type AccountEmailUpdate, type AccountRead } from '@/api/generated'
import { ACCOUNT_QUERY_KEY, endSessionIfRejected } from '@/features/auth/session'

/**
 * Changes the login email, confirmed with the current password (`PUT /account/email`).
 *
 * Stale identity in the account menu after an email change would undermine the menu's whole
 * purpose (docs/design/account-settings.md, *Success*), so the returned account is written into
 * the session cache immediately and the key is invalidated behind it.
 */
export function useUpdateEmail() {
  const queryClient = useQueryClient()

  return useMutation<AccountRead, ApiError, AccountEmailUpdate>({
    mutationFn: (body) => unwrap(updateAccountEmail({ body })),
    onError: (error) => endSessionIfRejected(queryClient, error),
    onSuccess: async (account) => {
      queryClient.setQueryData(ACCOUNT_QUERY_KEY, account)
      await queryClient.invalidateQueries({ queryKey: ACCOUNT_QUERY_KEY })
    },
  })
}
