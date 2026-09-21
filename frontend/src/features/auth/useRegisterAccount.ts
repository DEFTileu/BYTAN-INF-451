import { useMutation } from '@tanstack/react-query'

import { ApiError, unwrap } from '@/api/client'
import { registerAccount, type AccountRead, type RegisterRequest } from '@/api/generated'

/**
 * Creates a BYTAN account.
 *
 * Registration never logs the student in (BYTAN-12 QA scenario 1 sends them to `/login`), so
 * this hook does not touch any session/query cache beyond its own mutation state.
 */
export function useRegisterAccount() {
  return useMutation<AccountRead, ApiError, RegisterRequest>({
    mutationFn: (body) => unwrap(registerAccount({ body })),
  })
}
