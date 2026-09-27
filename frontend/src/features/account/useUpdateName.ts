import { useMutation, useQueryClient } from '@tanstack/react-query'

import { ApiError, unwrap } from '@/api/client'
import { updateAccountName, type AccountNameUpdate, type AccountRead } from '@/api/generated'
import { ACCOUNT_QUERY_KEY, endSessionIfRejected } from '@/features/auth/session'

/**
 * Sets or clears the student's first and last name (`PUT /account/name`).
 *
 * The response is the updated account, so it is written into the session cache at once — the
 * account menu and this screen's prefill agree without waiting — and the key is then invalidated
 * so the session is re-read from the server rather than trusted from a write.
 */
export function useUpdateName() {
  const queryClient = useQueryClient()

  return useMutation<AccountRead, ApiError, AccountNameUpdate>({
    mutationFn: (body) => unwrap(updateAccountName({ body })),
    onError: (error) => endSessionIfRejected(queryClient, error),
    onSuccess: async (account) => {
      queryClient.setQueryData(ACCOUNT_QUERY_KEY, account)
      await queryClient.invalidateQueries({ queryKey: ACCOUNT_QUERY_KEY })
    },
  })
}
