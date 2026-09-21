import { createContext } from 'react'

import type { AccountRead } from '@/api/generated'

export interface AuthContextValue {
  /**
   * `undefined` — the boot session check has not resolved yet.
   * `null` — resolved: no session (logged out, or `useLogout` just cleared one).
   * `AccountRead` — resolved: a session exists.
   */
  account: AccountRead | null | undefined
  /** True only while the *first* session check is in flight — see `useAccountQuery`. */
  isLoading: boolean
  isAuthenticated: boolean
}

/**
 * Split out of `AuthProvider.tsx`/`useAuth.ts` so each of those files exports only one thing
 * (a component, a hook) — React Fast Refresh warns about a file that exports both.
 */
export const AuthContext = createContext<AuthContextValue | undefined>(undefined)
