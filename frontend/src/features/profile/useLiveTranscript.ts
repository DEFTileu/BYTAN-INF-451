import { useQuery } from '@tanstack/react-query'

import { unwrap } from '@/api/client'
import { getLiveTranscript } from '@/api/generated'

export const LIVE_TRANSCRIPT_QUERY_KEY = ['profile', 'live-transcript'] as const

/** Mounted only inside Transcript; opening Profile cannot start this SDU request. */
export function useLiveTranscript() {
  return useQuery({
    queryKey: LIVE_TRANSCRIPT_QUERY_KEY,
    queryFn: () => unwrap(getLiveTranscript()),
    staleTime: 10 * 60 * 1000,
    retry: false,
  })
}
