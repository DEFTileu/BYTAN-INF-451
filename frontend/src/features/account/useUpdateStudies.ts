import { useMutation, useQueryClient } from '@tanstack/react-query'

import { ApiError, unwrap } from '@/api/client'
import {
  updateAccountStudies,
  type StudentStudiesRead,
  type StudentStudiesUpdate,
} from '@/api/generated'
import { ACCOUNT_STUDIES_QUERY_KEY } from '@/features/account/useAccountStudies'
import { endSessionIfRejected } from '@/features/auth/session'
import { PROFILE_QUERY_KEY } from '@/features/profile/useProfile'

/**
 * Saves the programme and year of study (`PUT /account/studies`). The first save creates the
 * student record on the server.
 *
 * The response is exactly what `GET /account/studies` returns, so it is written into that cache at
 * once — the section is not-dirty the moment the save lands, and leaves its empty state — and then
 * both reads are invalidated: the studies read so the server stays the source, and the profile
 * because it now reads the linked student this save may just have created.
 */
export function useUpdateStudies() {
  const queryClient = useQueryClient()

  return useMutation<StudentStudiesRead, ApiError, StudentStudiesUpdate>({
    mutationFn: (body) => unwrap(updateAccountStudies({ body })),
    onError: (error) => endSessionIfRejected(queryClient, error),
    onSuccess: async (studies) => {
      queryClient.setQueryData(ACCOUNT_STUDIES_QUERY_KEY, studies)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ACCOUNT_STUDIES_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: PROFILE_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: ['registration'] }),
      ])
    },
  })
}
