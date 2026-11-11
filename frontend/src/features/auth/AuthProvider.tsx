import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'

import { ApiError, api } from '@/api/http'
import type { Me } from '@/api/types'
import { AuthContext } from '@/features/auth/authContext'

export const ME_KEY = ['me'] as const

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data, isLoading } = useQuery({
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
  return (
    <AuthContext.Provider value={{ account: data, isLoading, isAuthenticated: !!data }}>
      {children}
    </AuthContext.Provider>
  )
}
