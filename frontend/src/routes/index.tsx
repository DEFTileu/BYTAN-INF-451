import { Navigate, type RouteObject } from 'react-router-dom'

import { AppLayout } from '@/components/AppLayout'
import { CoursesPage } from '@/pages/CoursesPage'
import { NotFoundPage } from '@/pages/NotFoundPage'

export const routes: RouteObject[] = [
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
