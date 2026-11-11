import { Navigate, type RouteObject } from 'react-router-dom'

import { AuthPage } from '@/features/auth/AuthPage'
import { useAuth } from '@/features/auth/useAuth'
import { LandingPage } from '@/features/landing/LandingPage'
import { WorkspacePage } from '@/features/workspace/WorkspacePage'

function Home() {
  const { isLoading, isAuthenticated } = useAuth()
  if (isLoading) return null
  return isAuthenticated ? <WorkspacePage /> : <LandingPage />
}

function SignedIn({ children }: { children: React.ReactNode }) {
  const { isLoading, isAuthenticated } = useAuth()
  if (isLoading) return null
  return isAuthenticated ? children : <Navigate to="/login" replace />
}

function SignedOut({ children }: { children: React.ReactNode }) {
  const { isLoading, isAuthenticated } = useAuth()
  if (isLoading) return null
  return isAuthenticated ? <Navigate to="/" replace /> : children
}

export const routes: RouteObject[] = [
  { path: '/', element: <Home /> },
  {
    path: '/chat/:chatId',
    element: (
      <SignedIn>
        <WorkspacePage />
      </SignedIn>
    ),
  },
  {
    path: '/login',
    element: (
      <SignedOut>
        <AuthPage mode="login" />
      </SignedOut>
    ),
  },
  {
    path: '/register',
    element: (
      <SignedOut>
        <AuthPage mode="register" />
      </SignedOut>
    ),
  },
  { path: '*', element: <Navigate to="/" replace /> },
]
