import { Navigate, useParams, type RouteObject } from 'react-router-dom'

import { AdminCatalogPage } from '@/features/admin/AdminCatalogPage'
import { AdminPage } from '@/features/admin/AdminPage'
import { AdminUserPage, AdminUsersPage } from '@/features/admin/AdminUsersPage'
import { AuthPage } from '@/features/auth/AuthPage'
import { useAuth } from '@/features/auth/useAuth'
import { CatalogPage } from '@/features/catalog/CatalogPage'
import { LandingPage } from '@/features/landing/LandingPage'
import { WorkspacePage } from '@/features/workspace/WorkspacePage'
import { chatPath, isChatId } from '@/routes/paths'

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

/** `/<uuid>` opens that chat; any other single segment is not a page. */
function ChatRoute() {
  const { chatId } = useParams()
  if (!isChatId(chatId)) return <Navigate to="/" replace />
  return (
    <SignedIn>
      <WorkspacePage />
    </SignedIn>
  )
}

/** Links saved before chats moved from /chat/<id> to /<id>. */
function OldChatPath() {
  const { chatId } = useParams()
  return <Navigate to={isChatId(chatId) ? chatPath(chatId) : '/'} replace />
}

function SignedOut({ children }: { children: React.ReactNode }) {
  const { isLoading, isAuthenticated } = useAuth()
  if (isLoading) return null
  return isAuthenticated ? <Navigate to="/" replace /> : children
}

export const routes: RouteObject[] = [
  { path: '/admin', element: <AdminPage /> },
  { path: '/admin/catalog', element: <AdminCatalogPage /> },
  { path: '/admin/users', element: <AdminUsersPage /> },
  { path: '/admin/users/:id', element: <AdminUserPage /> },
  { path: '/', element: <Home /> },
  {
    path: '/catalog',
    element: (
      <SignedIn>
        <CatalogPage />
      </SignedIn>
    ),
  },
  // Dev builds only; Vite drops the branch and the page from the production bundle.
  ...(import.meta.env.DEV
    ? [
        {
          path: '/dev/plan',
          lazy: async () => ({
            Component: (await import('@/features/plan/PlanPreviewPage')).PlanPreviewPage,
          }),
        },
      ]
    : []),
  { path: '/:chatId', element: <ChatRoute /> },
  { path: '/chat/:chatId', element: <OldChatPath /> },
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
