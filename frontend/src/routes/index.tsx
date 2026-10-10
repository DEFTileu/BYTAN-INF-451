import { type RouteObject } from 'react-router-dom'

import { CoursesPage } from '@/pages/CoursesPage'
import { LoginPage } from '@/pages/LoginPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { RegisterPage } from '@/pages/RegisterPage'
import { RegistrationAssistantPage } from '@/pages/RegistrationAssistantPage'
import { ProtectedRoute } from '@/routes/ProtectedRoute'
import { RedirectHome } from '@/routes/RedirectHome'
import { LOGIN_PATH, REGISTER_PATH } from '@/routes/paths'

export const routes: RouteObject[] = [
  ...(import.meta.env.DEV
    ? [
        {
          path: '/demo/schedule/:scenario?',
          lazy: async () => {
            const { ScheduleDemoPage } = await import('@/pages/ScheduleDemoPage')
            return { Component: ScheduleDemoPage }
          },
        },
      ]
    : []),
  { path: LOGIN_PATH, element: <LoginPage /> },
  { path: REGISTER_PATH, element: <RegisterPage /> },
  {
    path: '/',
    // Every route below requires a resolved session — ProtectedRoute redirects an anonymous
    // visitor to /login?next=… and shows the app-shell skeleton while the session check is in
    // flight (docs/design/auth-register-login.md §6.3).
    element: <ProtectedRoute />,
    children: [
      { index: true, element: <RegistrationAssistantPage /> },
      // The assistant sidebar links to the course catalog.
      { path: 'courses', element: <CoursesPage /> },
      // Retired URLs only redirect, so an existing link or bookmark still lands somewhere useful.
      // Profile, settings and admin are panes of the account dialog (`ProfileDialogHost`).
      { path: 'assistant', element: <RedirectHome /> },
      { path: 'profile', element: <RedirectHome panel="profile" /> },
      { path: 'settings', element: <RedirectHome panel="settings" /> },
      { path: 'admin', element: <RedirectHome panel="admin" /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
