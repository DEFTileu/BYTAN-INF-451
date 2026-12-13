import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Me, Profile, TranscriptRow } from '@/api/types'
import { AuthProvider } from '@/features/auth/AuthProvider'

import { ProfileDialog, type ProfileTab } from './ProfileDialog'

const SDU_ME: Me = {
  id: 'u1',
  email: 'dana@sdu.edu.kz',
  first_name: 'Dana',
  last_name: 'S.',
  program: 'Information Systems',
  year: 3,
  credit_limit: 21,
  source: 'sdu',
  language: 'en',
  theme: 'system',
  is_admin: false,
  demo_data: false,
  synced_at: new Date(Date.now() - 3 * 3600_000).toISOString(),
}

const TRANSCRIPT: TranscriptRow[] = [
  { code: 'MAT161', title: 'Calculus I', grade: 'B', passed: true, credits: 5 },
  { code: 'INF151', title: 'Programming I', grade: 'A', passed: true, credits: 5 },
  { code: 'INF161', title: 'Discrete Mathematics', grade: 'B+', passed: true, credits: 5 },
  { code: 'INF251', title: 'Data Structures and Algorithms', grade: 'B', passed: true, credits: 5 },
  { code: 'INF264', title: 'Databases', grade: 'A-', passed: true, credits: 5 },
  { code: 'INF271', title: 'Operating Systems', grade: 'F', passed: false, credits: 5 },
]

interface Call {
  method: string
  url: string
  body: unknown
}

/** A stand-in for the three endpoints the dialog talks to. Records every call it receives. */
function fakeServer({
  failPatch = false,
  me: start = SDU_ME,
}: { failPatch?: boolean; me?: Me } = {}) {
  let me: Me = { ...start }
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET'
      const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined
      calls.push({ method, url, body })
      if (url === '/api/auth/me') return json(me)
      if (url === '/api/me/profile') {
        const profile: Profile = {
          me,
          transcript: TRANSCRIPT,
          study_plan: ['INF271'],
          preferences: { earliest_start: null, free_days: [] },
        }
        return json(profile)
      }
      if (url === '/api/me' && method === 'PATCH') {
        if (failPatch) return json({ error: 'server', message: 'boom' }, 500)
        me = { ...me, ...body }
        return json(me)
      }
      if (url === '/api/auth/logout') return new Response(null, { status: 204 })
      return json({ error: 'not_found', message: 'no route' }, 404)
    }),
  )
  return {
    patches: () => calls.filter((call) => call.method === 'PATCH'),
    logouts: () => calls.filter((call) => call.url === '/api/auth/logout'),
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Desktop layout (≥768px) when `desktop` is true; the phone sheet otherwise. */
function viewport(desktop: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: desktop && query === '(min-width: 768px)',
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  )
}

function LocationProbe() {
  return <div data-testid="path">{useLocation().pathname}</div>
}

/** Mounts the dialog the way the app does: opened from a button that gets focus back on close. */
function Harness({
  initialTab,
  onClose,
  startOpen,
}: {
  initialTab?: ProfileTab
  onClose: () => void
  startOpen: boolean
}) {
  const [open, setOpen] = useState(startOpen)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open profile
      </button>
      <ProfileDialog
        open={open}
        initialTab={initialTab}
        onClose={() => {
          setOpen(false)
          onClose()
        }}
      />
    </>
  )
}

function renderDialog({
  initialTab,
  startOpen = true,
}: { initialTab?: ProfileTab; startOpen?: boolean } = {}) {
  const onClose = vi.fn()
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/chat/1']}>
          <Routes>
            <Route
              path="/chat/:id"
              element={<Harness initialTab={initialTab} onClose={onClose} startOpen={startOpen} />}
            />
            <Route path="*" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
  return { user, onClose }
}

/** Waits until the profile has loaded and the dialog is showing it. */
async function loaded() {
  await waitFor(() => expect(screen.queryByText('Loading your profile…')).not.toBeInTheDocument())
}

beforeEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('ProfileDialog (desktop)', () => {
  beforeEach(() => viewport(true))

  it.each([true, false])('shows the admin link when is_admin is %s', async (isAdmin) => {
    fakeServer({ me: { ...SDU_ME, is_admin: isAdmin } })
    const { user } = renderDialog({ initialTab: 'account' })
    await loaded()
    if (isAdmin) {
      await user.click(screen.getByRole('link', { name: 'Administration' }))
      expect(screen.getByTestId('path')).toHaveTextContent('/admin')
    } else expect(screen.queryByRole('link', { name: 'Administration' })).toBeNull()
  })

  it('is a modal dialog labelled by its title and shows the profile', async () => {
    fakeServer()
    renderDialog()
    const dialog = await screen.findByRole('dialog', { name: 'Your profile' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    await loaded()
    expect(within(dialog).getByText('Dana S.')).toBeInTheDocument()
    expect(within(dialog).getByText('5 of 6 taken')).toBeInTheDocument()
    expect(within(dialog).getByText('SDU Platform · synced 3 hours ago')).toBeInTheDocument()
  })

  it('switches tabs by click and by arrow keys', async () => {
    fakeServer()
    const { user } = renderDialog()
    await loaded()

    await user.click(screen.getByRole('tab', { name: 'Transcript' }))
    expect(screen.getByRole('tab', { name: 'Transcript' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Operating Systems')).toBeInTheDocument()
    expect(screen.getByText('INF271 is in your plan as a retake')).toBeInTheDocument()

    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('tab', { name: 'Account' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Account' })).toHaveFocus()
    expect(screen.getByLabelText('First name')).toHaveValue('Dana')

    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('tab', { name: 'Studies' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('From SDU Platform')).toBeInTheDocument()
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'profile-tab-studies')
  })

  it('closes on Escape and returns focus to the button that opened it', async () => {
    fakeServer()
    const { user, onClose } = renderDialog({ startOpen: false })
    await user.click(screen.getByRole('button', { name: 'Open profile' }))
    await loaded()
    expect(screen.getByRole('tab', { name: 'Profile' })).toHaveFocus()

    await user.keyboard('{Escape}')

    expect(onClose).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Open profile' })).toHaveFocus()
  })

  it('saves changed names with PATCH and confirms', async () => {
    const server = fakeServer()
    const { user } = renderDialog({ initialTab: 'account' })
    await loaded()

    const save = screen.getByRole('button', { name: 'Save changes' })
    expect(save).toBeDisabled()

    const first = screen.getByLabelText('First name')
    await user.clear(first)
    await user.type(first, 'Danara')
    await user.click(save)

    await waitFor(() =>
      expect(server.patches()).toEqual([
        { method: 'PATCH', url: '/api/me', body: { first_name: 'Danara', last_name: 'S.' } },
      ]),
    )
    expect(await screen.findByRole('status')).toHaveTextContent('Saved')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled())
  })

  it('applies a theme at once and saves it to the account', async () => {
    const server = fakeServer()
    const { user } = renderDialog({ initialTab: 'account' })
    await loaded()

    await user.click(screen.getByRole('radio', { name: 'Dark' }))

    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    await waitFor(() =>
      expect(server.patches()).toEqual([expect.objectContaining({ body: { theme: 'dark' } })]),
    )
  })

  it('switches its own text to the language the student picks', async () => {
    const server = fakeServer()
    const { user } = renderDialog({ initialTab: 'account' })
    await loaded()

    await user.click(screen.getByRole('radio', { name: 'Русский' }))

    expect(await screen.findByRole('dialog', { name: 'Ваш профиль' })).toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: 'Язык' })).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Учёба' }))
    expect(screen.getByRole('heading', { name: 'Учёба' })).toBeInTheDocument()
    expect(server.patches()).toEqual([expect.objectContaining({ body: { language: 'ru' } })])
  })

  it('saves the year of study from the Studies tab for an email account', async () => {
    const server = fakeServer({ me: { ...SDU_ME, source: 'email' } })
    const { user } = renderDialog({ initialTab: 'studies' })
    await loaded()

    await user.selectOptions(screen.getByLabelText('Year of study'), '4')

    await waitFor(() =>
      expect(server.patches()).toEqual([expect.objectContaining({ body: { year: 4 } })]),
    )
  })

  it('signs out, then leaves for the landing page', async () => {
    const server = fakeServer()
    const { user, onClose } = renderDialog()
    await loaded()

    await user.click(screen.getByRole('button', { name: 'Sign out' }))

    await waitFor(() => expect(server.logouts()).toHaveLength(1))
    expect(onClose).toHaveBeenCalled()
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent(/^\/$/))
  })

  it('reports a failed save inline', async () => {
    fakeServer({ failPatch: true })
    const { user } = renderDialog({ initialTab: 'account' })
    await loaded()

    await user.type(screen.getByLabelText('Last name'), 'x')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save your changes')
  })

  it('shows demo data source in overview and studies for an SDU account when administrator demo mode is on', async () => {
    fakeServer({ me: { ...SDU_ME, demo_data: true } })
    const { user } = renderDialog()
    await loaded()

    expect(screen.getByText('Demo data · enabled by administrator')).toBeInTheDocument()
    expect(screen.queryByText(/SDU Platform/i)).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Studies' }))
    expect(screen.getByText('Demo data · enabled by administrator')).toBeInTheDocument()
    expect(screen.queryByText('From SDU Platform')).not.toBeInTheDocument()
  })
})

describe('ProfileDialog (phone)', () => {
  beforeEach(() => viewport(false))

  it('offers three tabs, and keeps the Studies fields inside Account', async () => {
    fakeServer()
    const { user } = renderDialog()
    await loaded()

    expect(screen.queryByRole('tab', { name: 'Studies' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Account' }))
    expect(screen.getByRole('heading', { name: 'Studies' })).toBeInTheDocument()
    expect(screen.getByText('From SDU Platform')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
  })
})
