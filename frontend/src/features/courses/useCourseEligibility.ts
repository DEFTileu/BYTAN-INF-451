import { useQuery } from '@tanstack/react-query'

import { unwrap } from '@/api/client'
import { checkEligibility } from '@/api/generated'

/**
 * Standalone catalog verdicts use the same default fixture student as useProfile. Do not use
 * the selection endpoint here: summing all visible courses would turn browsing into a cart.
 * No stale interval: remount/focus rechecks imported progress; future progress mutations can
 * invalidate ['eligibility']. Each course has its own cache entry and failure state.
 */
export function useCourseEligibility(courseCode: string) {
  return useQuery({
    queryKey: ['eligibility', 'default-student', courseCode],
    queryFn: ({ signal }) =>
      unwrap(checkEligibility({ path: { course_code: courseCode }, signal })),
    staleTime: 0,
    retry: false,
  })
}
