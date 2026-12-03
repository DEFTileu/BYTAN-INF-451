import { createContext } from 'react'

import type { Me } from '@/api/types'

export interface AuthContextValue {
  account: Me | null | undefined
  accessCheckFailed?: boolean
  isLoading: boolean
  isAuthenticated: boolean
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)
