import { useQuery } from '@tanstack/react-query'

import { unwrap } from '@/api/client'
import { getSignInMethods, type SignInMethods } from '@/api/generated'

export function useSignInMethods() {
  return useQuery<SignInMethods>({
    queryKey: ['auth', 'methods'],
    queryFn: () => unwrap(getSignInMethods()),
    // A deployment's sign-in methods change with its configuration, not within a visit.
    staleTime: 5 * 60 * 1000,
  })
}
