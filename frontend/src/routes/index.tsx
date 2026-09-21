import { Navigate, type RouteObject } from 'react-router-dom'

import { AppLayout } from '@/components/AppLayout'
import { CoursesPage } from '@/pages/CoursesPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { RegisterPage } from '@/pages/RegisterPage'
import { REGISTER_PATH } from '@/routes/paths'

export const routes: RouteObject[] = [
  // Auth screens use `AuthLayout`, not `AppLayout` — they sit outside the authenticated shell.
  { path: REGISTER_PATH, element: <RegisterPage /> },
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: <Navigate to="/courses" replace /> },
      { path: 'courses', element: <CoursesPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
