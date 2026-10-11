import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createBrowserRouter } from 'react-router-dom'

import { createQueryClient } from '@/api/queryClient'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { handleSduSessionExpired } from '@/features/auth/session'
import { BootIntro } from '@/features/boot-intro/BootIntro'
import { routes } from '@/routes'

const queryClient = createQueryClient((reason) =>
  handleSduSessionExpired(router.navigate, queryClient, reason),
)

const router = createBrowserRouter(routes)

export function App() {
  // Standalone development demos must not resolve a real account or run the boot overlay.
  if (import.meta.env.DEV && window.location.pathname.startsWith('/demo/schedule'))
    return <RouterProvider router={router} />
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
        <BootIntro />
      </AuthProvider>
    </QueryClientProvider>
  )
}
