import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { AccountRead, AdminSettingsRead } from '@/api/generated'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { ProfileDialogHost } from '@/features/profile/ProfileDialogHost'

const api = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  getAdminSettings: vi.fn(),
  updateAdminSettings: vi.fn(),
}))

vi.mock('@/api/generated', () => api)

function ok<T>(data: T) {
  return Promise.resolve({ data, response: { ok: true, status: 200 } })
}

function fail(status: number, code: string, message: string) {
  return Promise.resolve({
    error: { error: { code, message } },
    response: { ok: false, status },
  })
}

const LIVE: AdminSettingsRead = {
  sdu_sign_in_open: false,
  data_source: 'live',
  sdu_key_configured: true,
}

function account(isAdmin: boolean): AccountRead {
  return {
    id: 'acc-1',
    email: 'admin@sdu.edu.kz',
    created_at: '2026-01-14T09:30:00Z',
    is_admin: isAdmin,
    profile_source: 'bytan',
    profile_editable: true,
  } as AccountRead
}

function renderPage(isAdmin = true) {
  api.getCurrentAccount.mockReturnValue(ok(account(isAdmin)))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/?panel=admin']}>
          <ProfileDialogHost />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('admin panel', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    api.getAdminSettings.mockReturnValue(ok(LIVE))
  })

  it('shows the toggle and the deployment status', async () => {
    renderPage()
    expect(await screen.findByRole('switch', { name: /SDU sign-in open/ })).not.toBeChecked()
    expect(screen.getByRole('tab', { name: 'Admin', selected: true })).toBeInTheDocument()
    expect(screen.getByText('Live')).toBeInTheDocument()
    expect(screen.getByText('Yes')).toBeInTheDocument()
    expect(screen.queryByText(/disabled by the deployment/)).not.toBeInTheDocument()
  })

  it('saves the flipped value and confirms it', async () => {
    api.updateAdminSettings.mockImplementation(() => {
      api.getAdminSettings.mockReturnValue(ok({ ...LIVE, sdu_sign_in_open: true }))
      return ok({ ...LIVE, sdu_sign_in_open: true })
    })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('switch', { name: /SDU sign-in open/ }))

    expect(api.updateAdminSettings).toHaveBeenCalledWith({ body: { sdu_sign_in_open: true } })
    expect(await screen.findAllByText('Saved')).not.toHaveLength(0)
    await waitFor(() => expect(screen.getByRole('switch')).toBeChecked())
  })

  it('reverts and shows the error when the save fails', async () => {
    api.updateAdminSettings.mockImplementation(() => fail(500, 'internal_error', 'Boom'))
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('switch', { name: /SDU sign-in open/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Boom')
    await waitFor(() => expect(screen.getByRole('switch')).not.toBeChecked())
  })

  it('warns when the deployment is on fixtures or has no key', async () => {
    api.getAdminSettings.mockReturnValue(
      ok({ sdu_sign_in_open: true, data_source: 'fixture', sdu_key_configured: false }),
    )
    renderPage()
    expect(await screen.findByText(/Live SDU is disabled by the deployment/)).toBeInTheDocument()
    expect(screen.getByText('Fixture')).toBeInTheDocument()
    expect(screen.getByRole('switch')).toBeEnabled()
  })

  it('offers a retry when the settings fail to load', async () => {
    api.getAdminSettings.mockReturnValueOnce(fail(500, 'internal_error', 'Down'))
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('switch')).toBeInTheDocument()
  })

  it('shows nothing to a non-admin and does not ask the server', async () => {
    renderPage(false)
    await waitFor(() => expect(api.getCurrentAccount).toHaveBeenCalled())
    expect(screen.queryByRole('dialog', { hidden: true })).not.toBeInTheDocument()
    expect(api.getAdminSettings).not.toHaveBeenCalled()
  })
})
