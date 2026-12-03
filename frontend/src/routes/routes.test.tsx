import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation, useRoutes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/authContext'
import { routes } from '@/routes'

const ID = '2dc67e76c057439a94be4224ca8b230e'

let pathname = ''

function App() {
  pathname = useLocation().pathname
  return useRoutes(routes)
}

function landAt(path: string) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthContext.Provider value={{ account: null, isLoading: false, isAuthenticated: false }}>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
  return () => pathname
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 200 })),
  )
})
afterEach(() => vi.unstubAllGlobals())

describe('chat URLs', () => {
  it('treats /<uuid> as a chat that needs sign-in', async () => {
    const path = landAt(`/${ID}`)
    await waitFor(() => expect(path()).toBe('/login'))
  })

  it('sends old /chat/<uuid> links to /<uuid>', async () => {
    const path = landAt(`/chat/${ID}`)
    await waitFor(() => expect(path()).toBe('/login'))
  })

  it('keeps the course catalog behind sign-in', async () => {
    const path = landAt('/catalog')
    await waitFor(() => expect(path()).toBe('/login'))
  })

  it('sends any other single segment home', async () => {
    const path = landAt('/pricing')
    await waitFor(() => expect(path()).toBe('/'))
  })
})
