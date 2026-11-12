import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { unwrap } from '@/api/client'
import { recommendCourses } from '@/api/generated'

export const RECOMMENDATION_LIMIT = 5

/**
 * `appliedRemainingCredits` is the value the student last asked the ranking to use, not the live
 * credit check: a selection change alone never refetches. Order is the server's; nothing sorts.
 */
export function useRecommendations(appliedRemainingCredits: number | undefined) {
  return useQuery({
    queryKey: ['recommendations', { remainingCredits: appliedRemainingCredits ?? null }],
    queryFn: ({ signal }) =>
      unwrap(
        recommendCourses({
          query: {
            limit: RECOMMENDATION_LIMIT,
            ...(appliedRemainingCredits === undefined
              ? {}
              : { remaining_credits: appliedRemainingCredits }),
          },
          signal,
        }),
      ),
    placeholderData: keepPreviousData,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false,
  })
}
