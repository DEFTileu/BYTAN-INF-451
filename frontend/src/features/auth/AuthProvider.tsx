import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'

import { ApiError, api, onSessionEnded } from '@/api/http'
import type { Me } from '@/api/types'
import { AuthContext } from '@/features/auth/authContext'

export const ME_KEY = ['me'] as const

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const { data, isLoading, isError } = useQuery({
    queryKey: ME_KEY,
    queryFn: async () => {
      try {
        return await api<Me>('/api/auth/me')
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null
        throw error
      }
    },
    staleTime: Infinity,
    retry: false,
  })

  useEffect(
    () =>
      onSessionEnded(() => {
        // Keeps the ['me'] observer attached, so the tree re-renders into the signed-out screens.
        qc.removeQueries({ predicate: (query) => query.queryKey[0] !== ME_KEY[0] })
        qc.setQueryData(ME_KEY, null)
      }),
    [qc],
  )

  return (
    <AuthContext.Provider
      value={{ account: data, accessCheckFailed: isError, isLoading, isAuthenticated: !!data }}
    >
      {children}
    </AuthContext.Provider>
  )
}
