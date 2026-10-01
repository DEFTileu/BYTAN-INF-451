import { useMemo, type ReactNode } from 'react'

import { AuthContext, type AuthContextValue } from '@/features/auth/authContext'
import { useAccountQuery } from '@/features/auth/session'

/**
 * Resolves the session once, at the root of the app, and makes it available everywhere that
 * needs it — the protected-route guard (`routes/ProtectedRoute.tsx`), the assistant's account
 * menu, and `LoginForm`'s redirect-on-success target all read from here (via `useAuth`) rather than each
 * issuing their own `getCurrentAccount` call.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const accountQuery = useAccountQuery()

  const value = useMemo<AuthContextValue>(
    () => ({
      account: accountQuery.data,
      isLoading: accountQuery.isLoading,
      isAuthenticated: Boolean(accountQuery.data),
    }),
    [accountQuery.data, accountQuery.isLoading],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
