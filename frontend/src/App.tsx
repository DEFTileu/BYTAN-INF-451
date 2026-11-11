import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createBrowserRouter } from 'react-router-dom'

import { AuthProvider } from '@/features/auth/AuthProvider'
import { BootIntro } from '@/features/boot-intro/BootIntro'
import { routes } from '@/routes'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
})
const router = createBrowserRouter(routes)

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
        {/* The launch animation: the logo draws itself, then lands on [data-bi="tMark"]. */}
        <BootIntro />
      </AuthProvider>
    </QueryClientProvider>
  )
}
