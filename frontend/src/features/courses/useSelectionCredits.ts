import { useQuery } from '@tanstack/react-query'
import { unwrap } from '@/api/client'
import { checkEligibilityForSelection } from '@/api/generated'

/** Assessment belongs only to its exact ordered set of course codes. */
export function useSelectionCredits(courseCodes: string[]) {
  return useQuery({
    queryKey: ['selection-credits', 'default-fixture', courseCodes],
    queryFn: () => unwrap(checkEligibilityForSelection({ body: { course_codes: courseCodes } })),
    enabled: courseCodes.length > 0,
    staleTime: 0,
    retry: false,
  })
}
