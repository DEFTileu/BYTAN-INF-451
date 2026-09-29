import { useQuery } from '@tanstack/react-query'

import { getStudentProfile } from '@/api/generated'
import { unwrap } from '@/api/client'

/** Shared with the settings screen's studies save, which invalidates it. */
export const PROFILE_QUERY_KEY = ['profile'] as const

/**
 * The signed-in student's program, credit budget and transcript.
 *
 * `staleTime` is long on purpose and per-query (`react-frontend`): a transcript changes when a
 * semester's grades are imported, not while the student is browsing. The cart, by contrast, must
 * not be cached like this.
 */
export function useProfile() {
  return useQuery({
    queryKey: PROFILE_QUERY_KEY,
    queryFn: () => unwrap(getStudentProfile()),
    staleTime: 10 * 60 * 1000,
  })
}
