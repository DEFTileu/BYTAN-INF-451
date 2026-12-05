import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/api/http'
import { AuthProvider, ME_KEY } from '@/features/auth/AuthProvider'
import { useAuth } from '@/features/auth/useAuth'

const ME = {
  id: '1',
  email: 'student@sdu.edu.kz',
  first_name: '',
  last_name: '',
  program: '',
  year: null,
  credit_limit: 21,
  source: 'email',
  language: 'en',
  theme: 'system',
  is_admin: false,
  demo_data: true,
  synced_at: null,
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const fetchMock = vi.fn()

function Probe() {
  const { isAuthenticated } = useAuth()
  return <p>{isAuthenticated ? 'Signed in' : 'Signed out'}</p>
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AuthProvider', () => {
  it('shows the signed-out screens when the session ends', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url === '/api/auth/me') return json(ME)
      if (url === '/api/courses')
        return json({ error: 'unauthenticated', message: 'Sign in.' }, 401)
      throw new Error(`unexpected request ${url}`)
    })
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </QueryClientProvider>,
    )
    expect(await screen.findByText('Signed in')).toBeInTheDocument()

    await expect(api('/api/courses')).rejects.toThrow()

    await waitFor(() => expect(screen.getByText('Signed out')).toBeInTheDocument())
    expect(qc.getQueryData(ME_KEY)).toBeNull()
  })
})
