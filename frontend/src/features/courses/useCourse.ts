import { useQuery } from '@tanstack/react-query'

import { unwrap } from '@/api/client'
import { getCourse } from '@/api/generated'

/** Fetch requirement titles independently of the filtered catalog results. */
export function useCourse(code: string) {
  return useQuery({
    queryKey: ['course', code],
    queryFn: ({ signal }) => unwrap(getCourse({ path: { code }, signal })),
    staleTime: 5 * 60 * 1000,
    retry: false,
  })
}
