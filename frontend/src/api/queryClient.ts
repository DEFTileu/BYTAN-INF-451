import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'

import { ApiError } from '@/api/client'

/**
 * The app's QueryClient. `onSessionExpired` runs once for any request the server rejected with
 * `sdu_session_expired` (the student's portal session ended; the BYTAN cookie may still be valid),
 * so no screen has to handle it itself.
 */
export function createQueryClient(onSessionExpired: () => void) {
  const handle = (error: unknown) => {
    if (error instanceof ApiError && error.status === 401 && error.code === 'sdu_session_expired') {
      onSessionExpired()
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
