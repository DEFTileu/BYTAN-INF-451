import { useMutation, useQueryClient } from '@tanstack/react-query'

import { unwrap } from '@/api/client'
import { logout } from '@/api/generated'
import { resetSession } from '@/features/auth/session'

/**
 * Ends the session.
 *
 * `onSettled` (not `onSuccess`) clears the cached account regardless of whether the network call
 * itself succeeded — docs/design/auth-register-login.md §6.2: "a logout that 'fails' client side
 * should still drop local session state... don't trap them." Writing `null` (rather than
 * invalidating and letting the query refetch) updates every consumer synchronously, with no extra
 * `/auth/me` round trip and no loading flash.
 */
export function useLogout() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: () => unwrap(logout()),
    onSettled: () => {
      // Everything cached belonged to the session that just ended — see `resetSession`.
      resetSession(queryClient, null)
    },
  })
}
