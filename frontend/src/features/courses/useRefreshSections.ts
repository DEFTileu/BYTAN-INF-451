import { useMutation, useQueryClient } from '@tanstack/react-query'

import { unwrap } from '@/api/client'
import { refreshCourseSections } from '@/api/generated'

/** Re-fetches one course's seats from the source, then refreshes everything that shows them. */
export function useRefreshSections(code: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => unwrap(refreshCourseSections({ path: { code } })),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['courses'] }),
        queryClient.invalidateQueries({ queryKey: ['course', code] }),
      ])
    },
  })
}
