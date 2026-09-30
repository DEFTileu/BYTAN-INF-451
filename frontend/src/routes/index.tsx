import { Navigate, type RouteObject } from 'react-router-dom'

import { AppLayout } from '@/components/AppLayout'
import { AdminPage } from '@/pages/AdminPage'
import { CoursesPage } from '@/pages/CoursesPage'
import { LoginPage } from '@/pages/LoginPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { RegistrationAssistantPage } from '@/pages/RegistrationAssistantPage'
import { RegisterPage } from '@/pages/RegisterPage'
import { ProtectedRoute } from '@/routes/ProtectedRoute'
import {
  ADMIN_PATH,
  ASSISTANT_PATH,
  LOGIN_PATH,
  PROFILE_PANEL_LINK,
  REGISTER_PATH,
  SETTINGS_PANEL_LINK,
} from '@/routes/paths'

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
      // Profile and settings are a dialog now (`ProfileDialogHost`, mounted by `ProtectedRoute`);
      // the old routes only redirect, so an existing link or bookmark still lands on them.
      {
        path: 'profile',
        element: <Navigate to={`${ASSISTANT_PATH}${PROFILE_PANEL_LINK}`} replace />,
      },
      {
        path: 'settings',
        element: <Navigate to={`${ASSISTANT_PATH}${SETTINGS_PANEL_LINK}`} replace />,
      },
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <Navigate to="/courses" replace /> },
          { path: 'courses', element: <CoursesPage /> },
          { path: ADMIN_PATH.slice(1), element: <AdminPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]
