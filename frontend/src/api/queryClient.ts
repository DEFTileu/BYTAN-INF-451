import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'

import { ApiError } from '@/api/client'

/**
 * The app's QueryClient. `onSessionEnded` runs once for any request the server rejected with
 * `sdu_session_expired` (the student's portal session ended; the BYTAN cookie may still be valid)
 * or `sdu_source_disabled` (the deployment no longer serves SDU data), with that code as the
 * reason, so no screen has to handle it itself.
 */
export function createQueryClient(onSessionEnded: (reason: string) => void) {
  const handle = (error: unknown) => {
    if (!(error instanceof ApiError)) return
    if (error.status === 401 && error.code === 'sdu_session_expired') {
      onSessionEnded('sdu_session_expired')
    } else if (error.status === 403 && error.code === 'sdu_source_disabled') {
      onSessionEnded('sdu_source_disabled')
    }
  }

  return new QueryClient({
    queryCache: new QueryCache({ onError: handle }),
    mutationCache: new MutationCache({ onError: handle }),
    defaultOptions: {
      queries: {
        // A 4xx will not become a 2xx on retry.
        retry: (failureCount, error) => {
          const status = (error as { status?: number }).status ?? 500
          return status >= 500 && failureCount < 2
        },
        refetchOnWindowFocus: false,
      },
    },
  })
}
