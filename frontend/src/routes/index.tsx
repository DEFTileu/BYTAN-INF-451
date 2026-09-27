import { Navigate, type RouteObject } from 'react-router-dom'

import { AppLayout } from '@/components/AppLayout'
import { CoursesPage } from '@/pages/CoursesPage'
import { LoginPage } from '@/pages/LoginPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { AccountSettingsPage } from '@/pages/AccountSettingsPage'
import { ProfilePage } from '@/pages/ProfilePage'
import { RegistrationAssistantPage } from '@/pages/RegistrationAssistantPage'
import { RegisterPage } from '@/pages/RegisterPage'
import { ProtectedRoute } from '@/routes/ProtectedRoute'
import { LOGIN_PATH, REGISTER_PATH } from '@/routes/paths'

export const routes: RouteObject[] = [
  // Auth screens use `AuthLayout`, not `AppLayout` — they sit outside the authenticated shell.
  { path: REGISTER_PATH, element: <RegisterPage /> },
  { path: LOGIN_PATH, element: <LoginPage /> },
  {
    path: '/',
    // Every route below requires a resolved session — ProtectedRoute redirects an anonymous
    // visitor to /login?next=… and shows the app-shell skeleton while the session check is in
    // flight (docs/design/auth-register-login.md §6.3).
    element: <ProtectedRoute />,
    children: [
      { path: 'assistant', element: <RegistrationAssistantPage /> },
      // Reached from the assistant's sidebar. Like the assistant, it owns the whole viewport and
      // carries its own way back, so it sits outside `AppLayout` rather than under its navbar.
      { path: 'profile', element: <ProfilePage /> },
      // The profile's sibling, opened from the same account menu — the same surface for the same
      // reason (docs/design/account-settings.md, *Which surface*).
      { path: 'settings', element: <AccountSettingsPage /> },
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <Navigate to="/courses" replace /> },
          { path: 'courses', element: <CoursesPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]
