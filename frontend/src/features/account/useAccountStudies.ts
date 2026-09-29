import { useQuery } from '@tanstack/react-query'

import { unwrap } from '@/api/client'
import { getAccountStudies, type StudentStudiesRead } from '@/api/generated'

/** Written by the studies save, so the section is current the moment a save lands. */
export const ACCOUNT_STUDIES_QUERY_KEY = ['account', 'studies'] as const

/**
 * The signed-in account's own programme and year (`GET /account/studies`).
 *
 * `null` is a real answer, not a failure: nothing has been saved yet, and the server never
 * substitutes the fixture's demo student — which is why this, not `GET /profile`, prefills the
 * settings form. `staleTime` is a minute: the values only change through this screen, which writes
 * the cache itself, and a short window still picks up a save made on another device.
 */
export function useAccountStudies() {
  return useQuery<StudentStudiesRead | null>({
    queryKey: ACCOUNT_STUDIES_QUERY_KEY,
    queryFn: () => unwrap(getAccountStudies()),
    staleTime: 60 * 1000,
  })
}
