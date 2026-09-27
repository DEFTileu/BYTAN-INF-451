import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { AccountRead, StudentStudiesRead } from '@/api/generated'
import { AccountMenu } from '@/components/AccountMenu'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { useAuth } from '@/features/auth/useAuth'
import { useProfile } from '@/features/profile/useProfile'
import { AccountSettingsPage } from '@/pages/AccountSettingsPage'

const api = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  getAccountStudies: vi.fn(),
  getStudentProfile: vi.fn(),
  updateAccountName: vi.fn(),
  updateAccountEmail: vi.fn(),
  updateAccountPassword: vi.fn(),
  updateAccountStudies: vi.fn(),
}))

// The generated client is the API boundary: everything above it — hooks, cache, components — is
// the real code under test.
vi.mock('@/api/generated', () => api)

const EMAIL = 'student@sdu.edu.kz'

const STUDIES: StudentStudiesRead = {
  program: 'Information Systems',
  year: 3,
  credit_limit: 30,
}

/** The fixture's demo student — what `GET /profile` used to fall back to for an unlinked account. */
const FIXTURE_STUDENT = { program: 'Information Systems', year: 3 }

/** What the fake server currently holds; the reads return it, the saves write it. */
let serverAccount: AccountRead
/** `null` is the server's "nothing saved yet". */
let serverStudies: StudentStudiesRead | null

function ok<T>(data: T, status = 200) {
  return Promise.resolve({ data, response: { ok: true, status } })
}

function fail(status: number, code: string, message: string, details?: Record<string, unknown>) {
  return Promise.resolve({
    error: { error: { code, message, details } },
    response: { ok: false, status },
  })
}

/** The real account menu, fed from the session exactly as the app shell feeds it. */
function MenuFromSession() {
  const { account } = useAuth()
  return account ? (
    <AccountMenu
      trigger="navbar"
      email={account.email}
      createdAt={account.created_at}
      onLogout={() => {}}
    />
  ) : null
}

/**
 * Another screen reading the profile at the same time — `/profile`'s own query, mounted, so a
 * studies save's invalidation of it is observable as a refetch the student would see.
 */
function ProfileProgramme() {
  const { data } = useProfile()
  return data ? <p>Profile programme: {data.program}</p> : null
}

async function renderPage({ withProfile = false } = {}) {
  const user = userEvent.setup()
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/settings']}>
          <Routes>
            <Route
              path="/settings"
              element={
                <>
                  <MenuFromSession />
                  {withProfile ? <ProfileProgramme /> : null}
                  <AccountSettingsPage />
                </>
              }
            />
            <Route path="/profile" element={<h1>Profile page</h1>} />
            <Route path="/assistant" element={<h1>Assistant page</h1>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
  // The session resolves first (in the app, `ProtectedRoute` guarantees it before this renders).
  await screen.findByRole('region', { name: 'Name' })
  return user
}

function section(name: 'Name' | 'Email' | 'Password' | 'Studies') {
  return within(screen.getByRole('region', { name }))
}

/**
 * Focus assertions also check the target is visible and enabled: jsdom will focus an element a
 * real browser refuses (a `visibility: hidden` one), and that must not make a test pass.
 */
function expectFocused(element: HTMLElement) {
  expect(element).toHaveFocus()
  expect(element).toBeVisible()
  expect(element).toBeEnabled()
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  serverAccount = {
    id: 'acc-1',
    email: EMAIL,
    created_at: '2026-01-14T09:30:00Z',
    first_name: null,
    last_name: null,
  }
  api.getCurrentAccount.mockImplementation(() => ok(serverAccount))
  serverStudies = STUDIES
  api.getAccountStudies.mockImplementation(() => ok(serverStudies))
  // The profile now reads the linked student, so it follows whatever studies were saved.
  api.getStudentProfile.mockImplementation(() =>
    ok({
      program: serverStudies?.program ?? 'Unlinked',
      year: serverStudies?.year ?? 1,
      credit_limit: 30,
      earned_credits: 0,
      passed_count: 0,
      failed_count: 0,
      completed: [],
      unknown_codes: [],
    }),
  )
  api.updateAccountName.mockImplementation(({ body }) => {
    serverAccount = { ...serverAccount, ...body }
    return ok(serverAccount)
  })
  api.updateAccountEmail.mockImplementation(({ body }) => {
    serverAccount = { ...serverAccount, email: body.email.toLowerCase() }
    return ok(serverAccount)
  })
  api.updateAccountPassword.mockImplementation(() => ok(null, 204))
  api.updateAccountStudies.mockImplementation(({ body }) => {
    serverStudies = { ...body, credit_limit: 30 }
    return ok(serverStudies)
  })
})

describe('AccountSettingsPage', () => {
  it('default: one h1, four sections in order, a back link, and every Save says why it is off', async () => {
    await renderPage()

    expect(screen.getByRole('heading', { level: 1, name: 'Account settings' })).toBeInTheDocument()
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(['Name', 'Email', 'Password', 'Studies'])
    expect(
      screen.getByRole('link', { name: 'Back to the registration assistant' }),
    ).toHaveAttribute('href', '/assistant')

    await screen.findByDisplayValue('Information Systems')
    for (const name of ['Name', 'Email', 'Password', 'Studies'] as const) {
      const save = section(name).getByRole('button', { name: 'Save' })
      expect(save).toBeDisabled()
      // The reason is text beside the button and in its description — not a tooltip.
      expect(save).toHaveAccessibleDescription('Nothing changed yet')
    }
  })

  describe('Name', () => {
    it('saves a name and confirms it in words and in a live region', async () => {
      const user = await renderPage()
      const name = section('Name')

      await user.type(name.getByLabelText('First name'), '  Aigerim ')
      await user.type(name.getByLabelText('Last name'), 'Nurlanqyzy')
      await user.click(name.getByRole('button', { name: 'Save' }))

      expect(api.updateAccountName).toHaveBeenCalledWith({
        body: { first_name: 'Aigerim', last_name: 'Nurlanqyzy' },
      })
      expect(await name.findByRole('status')).toHaveTextContent('Name saved')
      expect(name.getByText('Name saved', { selector: 'p:not([role])' })).toBeVisible()
      await waitFor(() => expect(name.getByRole('button', { name: 'Save' })).toBeDisabled())
    })

    it('clearing both fields sends null, not "", and says the name was removed', async () => {
      serverAccount = { ...serverAccount, first_name: 'Aigerim', last_name: 'N' }
      const user = await renderPage()
      const name = section('Name')

      await user.clear(name.getByLabelText('First name'))
      await user.clear(name.getByLabelText('Last name'))
      await user.click(name.getByRole('button', { name: 'Save' }))

      expect(api.updateAccountName).toHaveBeenCalledWith({
        body: { first_name: null, last_name: null },
      })
      expect(await name.findByRole('status')).toHaveTextContent('Name removed')
    })

    it('rejects only length, on blur, tied to the field', async () => {
      const user = await renderPage()
      const name = section('Name')
      const first = name.getByLabelText('First name')

      await user.click(first)
      await user.paste("O'Brien-".repeat(11))
      await user.tab()

      expect(first).toHaveAttribute('aria-invalid', 'true')
      expect(first).toHaveAccessibleDescription('First name can be at most 80 characters.')

      await user.click(name.getByRole('button', { name: 'Save' }))
      expect(api.updateAccountName).not.toHaveBeenCalled()
      expectFocused(first)
    })

    it('is optional: neither field is required', async () => {
      await renderPage()
      expect(section('Name').getByLabelText('First name')).not.toBeRequired()
      expect(section('Name').getByLabelText('Last name')).not.toBeRequired()
    })
  })

  describe('Email', () => {
    it('saves a new email, clears the password, and the account menu shows the new address', async () => {
      const user = await renderPage()
      const email = section('Email')
      const input = email.getByLabelText('New email')
      expect(input).toHaveValue(EMAIL)

      await user.clear(input)
      await user.type(input, 'new.address@sdu.edu.kz')
      await user.type(email.getByLabelText('Current password'), 'hunter2hunter2')
      await user.click(email.getByRole('button', { name: 'Save' }))

      expect(api.updateAccountEmail).toHaveBeenCalledWith({
        body: { email: 'new.address@sdu.edu.kz', current_password: 'hunter2hunter2' },
      })
      expect(await email.findByRole('status')).toHaveTextContent('Email saved')
      expect(email.getByLabelText('Current password')).toHaveValue('')
      expect(
        screen.getByRole('button', { name: 'Your account, new.address@sdu.edu.kz' }),
      ).toBeInTheDocument()
      expect(email.getByText('You sign in with new.address@sdu.edu.kz.')).toBeInTheDocument()
      expect(
        email.getByText('You stay signed in. Next time you log in, use your new email address.'),
      ).toBeInTheDocument()
    })

    it('uses the shared SDU rule on blur, and asks for the current password on submit', async () => {
      const user = await renderPage()
      const email = section('Email')
      const input = email.getByLabelText('New email')

      await user.clear(input)
      await user.type(input, 'someone@gmail.com')
      await user.tab()
      expect(input).toHaveAccessibleDescription('Use an @sdu.edu.kz email address.')

      await user.clear(input)
      await user.type(input, 'someone@sdu.edu.kz')
      // Already showing an error, so it re-validates while typing and the message clears.
      expect(input).not.toHaveAttribute('aria-invalid')

      await user.click(email.getByRole('button', { name: 'Save' }))
      const password = email.getByLabelText('Current password')
      expect(password).toHaveAccessibleDescription('Enter your current password.')
      expectFocused(password)
      expect(api.updateAccountEmail).not.toHaveBeenCalled()
    })

    it('a case-only edit is not a change, and says so', async () => {
      const user = await renderPage()
      const email = section('Email')
      const input = email.getByLabelText('New email')

      await user.clear(input)
      await user.type(input, 'Student@SDU.edu.kz')

      const save = email.getByRole('button', { name: 'Save' })
      expect(save).toBeDisabled()
      expect(save).toHaveAccessibleDescription('That is already your email address.')
    })

    it('a duplicate email lands on the email field, with focus, and no "Log in instead"', async () => {
      api.updateAccountEmail.mockImplementation(() =>
        fail(409, 'email_already_registered', 'Email already registered.'),
      )
      const user = await renderPage()
      const email = section('Email')
      const input = email.getByLabelText('New email')

      await user.clear(input)
      await user.type(input, 'taken@sdu.edu.kz')
      await user.type(email.getByLabelText('Current password'), 'hunter2hunter2')
      await user.click(email.getByRole('button', { name: 'Save' }))

      await waitFor(() =>
        expect(input).toHaveAccessibleDescription(
          'That email is already registered to another account.',
        ),
      )
      expect(input).toHaveAttribute('aria-invalid', 'true')
      expectFocused(input)
      expect(email.queryByRole('link', { name: /log in/i })).not.toBeInTheDocument()
      expect(email.queryByRole('alert')).not.toBeInTheDocument()
      // A failed save never clears what the student typed.
      expect(email.getByLabelText('Current password')).toHaveValue('hunter2hunter2')
    })

    it('a wrong current password lands on the Current password field', async () => {
      api.updateAccountEmail.mockImplementation(() =>
        fail(401, 'invalid_credentials', 'Incorrect email or password.'),
      )
      const user = await renderPage()
      const email = section('Email')

      await user.clear(email.getByLabelText('New email'))
      await user.type(email.getByLabelText('New email'), 'new@sdu.edu.kz')
      await user.type(email.getByLabelText('Current password'), 'wrong-password')
      await user.click(email.getByRole('button', { name: 'Save' }))

      const password = email.getByLabelText('Current password')
      await waitFor(() =>
        expect(password).toHaveAccessibleDescription('That is not your current password.'),
      )
      expectFocused(password)
      expect(email.getByLabelText('New email')).not.toHaveAttribute('aria-invalid')
    })
  })

  describe('Password', () => {
    async function fill(
      user: ReturnType<typeof userEvent.setup>,
      values: { current: string; next: string; confirm: string },
    ) {
      const password = section('Password')
      await user.type(password.getByLabelText('Current password'), values.current)
      await user.type(password.getByLabelText('New password'), values.next)
      await user.type(password.getByLabelText('Confirm new password'), values.confirm)
      return password
    }

    it('changes the password, clears all three fields, and says the session survives', async () => {
      const user = await renderPage()
      const password = await fill(user, {
        current: 'old-password',
        next: 'new-password-1',
        confirm: 'new-password-1',
      })

      expect(password.getByLabelText('New password')).toHaveAccessibleDescription(
        'At least 8 characters.',
      )
      await user.click(password.getByRole('button', { name: 'Save' }))

      expect(api.updateAccountPassword).toHaveBeenCalledWith({
        body: { current_password: 'old-password', new_password: 'new-password-1' },
      })
      expect(await password.findByRole('status')).toHaveTextContent('Password changed')
      for (const label of ['Current password', 'New password', 'Confirm new password']) {
        expect(password.getByLabelText(label)).toHaveValue('')
      }
      expect(
        password.getByText(
          'You stay signed in on this device. Any other device where you are signed in stays signed in too.',
        ),
      ).toBeInTheDocument()
    })

    it('a confirmation mismatch marks only the confirm field, on blur and on submit', async () => {
      const user = await renderPage()
      const password = await fill(user, {
        current: 'old-password',
        next: 'new-password-1',
        confirm: 'new-password-2',
      })
      await user.tab()

      const confirm = password.getByLabelText('Confirm new password')
      expect(confirm).toHaveAccessibleDescription('The two passwords do not match.')
      expect(password.getByLabelText('New password')).not.toHaveAttribute('aria-invalid')

      await user.click(password.getByRole('button', { name: 'Save' }))
      expect(api.updateAccountPassword).not.toHaveBeenCalled()
      expectFocused(confirm)
    })

    it('enforces the 8-character floor with the registration wording', async () => {
      const user = await renderPage()
      const password = await fill(user, {
        current: 'old-password',
        next: 'short',
        confirm: 'short',
      })

      await user.click(password.getByRole('button', { name: 'Save' }))

      const next = password.getByLabelText('New password')
      expect(next).toHaveAccessibleDescription('Password must be at least 8 characters.')
      expectFocused(next)
      expect(api.updateAccountPassword).not.toHaveBeenCalled()
    })

    it('counts characters as the server does: four emoji are four, not eight', async () => {
      const user = await renderPage()
      const password = await fill(user, {
        current: 'old-password',
        next: '😀😀😀😀',
        confirm: '😀😀😀😀',
      })
      await user.click(password.getByRole('button', { name: 'Save' }))

      expect(password.getByLabelText('New password')).toHaveAccessibleDescription(
        'Password must be at least 8 characters.',
      )
      expect(api.updateAccountPassword).not.toHaveBeenCalled()
    })

    it('a wrong current password lands on its field and clears nothing', async () => {
      api.updateAccountPassword.mockImplementation(() =>
        fail(401, 'invalid_credentials', 'Incorrect email or password.'),
      )
      const user = await renderPage()
      const password = await fill(user, {
        current: 'not-my-password',
        next: 'new-password-1',
        confirm: 'new-password-1',
      })
      await user.click(password.getByRole('button', { name: 'Save' }))

      const current = password.getByLabelText('Current password')
      await waitFor(() =>
        expect(current).toHaveAccessibleDescription('That is not your current password.'),
      )
      expectFocused(current)
      expect(password.getByLabelText('New password')).toHaveValue('new-password-1')
      expect(password.getByLabelText('Confirm new password')).toHaveValue('new-password-1')
      // The email section asked for no password here, so it shows nothing.
      expect(section('Email').getByLabelText('Current password')).not.toHaveAttribute(
        'aria-invalid',
      )
    })

    it('in flight: Saving… and a busy form, while the other sections stay editable', async () => {
      api.updateAccountPassword.mockImplementation(() => new Promise(() => {}))
      const user = await renderPage()
      const password = await fill(user, {
        current: 'old-password',
        next: 'new-password-1',
        confirm: 'new-password-1',
      })
      await user.click(password.getByRole('button', { name: 'Save' }))

      const saving = await password.findByRole('button', { name: 'Saving…' })
      expect(saving).toBeDisabled()
      expect(saving).toHaveAttribute('aria-busy', 'true')
      expect(saving.closest('form')).toHaveAttribute('aria-busy', 'true')
      expect(password.getByLabelText('New password')).toBeDisabled()

      // Separate requests: nothing implies an atomicity that does not exist.
      expect(section('Name').getByLabelText('First name')).toBeEnabled()
      expect(section('Email').getByLabelText('New email')).toBeEnabled()
      await user.type(section('Name').getByLabelText('First name'), 'A')
      expect(section('Name').getByRole('button', { name: 'Save' })).toBeEnabled()
    })

    it('a failure the server did not attribute is a section alert with retry, and takes focus', async () => {
      api.updateAccountPassword.mockImplementation(() =>
        fail(503, 'data_unavailable', 'The service is temporarily unavailable.'),
      )
      const user = await renderPage()
      const password = await fill(user, {
        current: 'old-password',
        next: 'new-password-1',
        confirm: 'new-password-1',
      })
      await user.click(password.getByRole('button', { name: 'Save' }))

      const alert = await password.findByRole('alert')
      expect(alert).toHaveTextContent('Could not change your password')
      expect(alert).toHaveTextContent('The service is temporarily unavailable.')
      expect(alert.parentElement).toHaveFocus()
      expect(alert.parentElement).toBeVisible()

      api.updateAccountPassword.mockImplementation(() => ok(null, 204))
      await user.click(password.getByRole('button', { name: 'Try again' }))
      expect(await password.findByRole('status')).toHaveTextContent('Password changed')
    })
  })

  describe('Studies', () => {
    it('nothing saved yet (null): a blank, editable form that says the save creates the record', async () => {
      serverStudies = null
      const user = await renderPage()
      const studies = section('Studies')

      const program = await studies.findByLabelText('Program')
      expect(program).toHaveValue('')
      expect(studies.getByLabelText('Year of study')).toHaveValue(null)
      expect(
        studies.getByText(
          'BYTAN does not know your programme yet. Saving it here is what creates your study record.',
        ),
      ).toBeInTheDocument()
      // The disclosure says what the first save does — it switches whose transcript is used.
      expect(studies.getByText(/^Saving this links BYTAN/)).toHaveTextContent(
        'Saving this links BYTAN to your own study record. From then on your profile, eligibility checks and recommendations use your own transcript instead of the demo data — and until your transcript is imported, that transcript is empty. The programme and year you enter are shown as you typed them and are not checked against SDU.',
      )
      // Not "Nothing changed yet" — with nothing stored, that would be false.
      const save = studies.getByRole('button', { name: 'Save' })
      expect(save).toBeDisabled()
      expect(save).toHaveAccessibleDescription('Fill in both fields to create your study record.')

      await user.type(program, 'Computer Science')
      expect(save).toBeDisabled()
      await user.type(studies.getByLabelText('Year of study'), '1')
      expect(save).toBeEnabled()
      expect(save).not.toHaveAccessibleDescription()
    })

    it('saving from empty creates the record, confirms it, and leaves the empty state', async () => {
      serverStudies = null
      const user = await renderPage()
      const studies = section('Studies')

      await user.type(await studies.findByLabelText('Program'), 'Computer Science')
      await user.type(studies.getByLabelText('Year of study'), '1')
      await user.click(studies.getByRole('button', { name: 'Save' }))

      expect(api.updateAccountStudies).toHaveBeenCalledWith({
        body: { program: 'Computer Science', year: 1 },
      })
      expect(await studies.findByText('Studies saved', { selector: 'p:not([role])' })).toBeVisible()
      expect(studies.getByText('Your degree programme and year of study.')).toBeInTheDocument()
      expect(studies.getByText(/^BYTAN uses your own study record/)).toBeInTheDocument()
      const save = studies.getByRole('button', { name: 'Save' })
      expect(save).toBeDisabled()
      // Re-read from the server after the save, not only trusted from the write.
      await waitFor(() => expect(api.getAccountStudies).toHaveBeenCalledTimes(2))
      expect(studies.getByLabelText('Program')).toHaveValue('Computer Science')
    })

    it('values that happen to equal the demo fixture still count as a change when nothing is saved', async () => {
      // The bug this endpoint closed: prefilled from the fixture, typing the fixture's own values
      // looked like "nothing changed", and the student could never create their record.
      serverStudies = null
      const user = await renderPage()
      const studies = section('Studies')

      await user.type(await studies.findByLabelText('Program'), FIXTURE_STUDENT.program)
      await user.type(studies.getByLabelText('Year of study'), String(FIXTURE_STUDENT.year))
      const save = studies.getByRole('button', { name: 'Save' })
      expect(save).toBeEnabled()

      await user.click(save)
      expect(api.updateAccountStudies).toHaveBeenCalledWith({ body: FIXTURE_STUDENT })
      expect(await studies.findByText('Studies saved', { selector: 'p:not([role])' })).toBeVisible()
    })

    it('loads behind a skeleton, then prefills; the disclosure is always there', async () => {
      let resolveProfile: (value: unknown) => void = () => {}
      api.getAccountStudies.mockImplementation(
        () => new Promise((resolve) => (resolveProfile = resolve)),
      )
      await renderPage()
      const studies = section('Studies')
      // Only Studies loads; the three sections above it are already usable.
      expect(section('Name').getByLabelText('First name')).toBeEnabled()
      expect(studies.queryByLabelText('Program')).not.toBeInTheDocument()

      // The disclosure is an info `Alert` (itself a status), so find the loading line by its words.
      expect(studies.getByText('Loading your program and year')).toHaveAttribute('role', 'status')
      expect(
        studies.getByText('BYTAN treats these as your own statement, not as verified records.'),
      ).toBeVisible()

      resolveProfile({ data: STUDIES, response: { ok: true, status: 200 } })
      expect(await studies.findByLabelText('Program')).toHaveValue('Information Systems')
      expect(studies.getByLabelText('Year of study')).toHaveValue(3)
      expect(studies.queryByText('Loading your program and year')).not.toBeInTheDocument()
      // Already linked: the disclosure describes the record in use, not a link still to be made.
      expect(
        studies.getByText(/^BYTAN uses your own study record: your profile, eligibility checks/),
      ).toHaveTextContent(
        'BYTAN uses your own study record: your profile, eligibility checks and recommendations use your own transcript instead of the demo data — and until your transcript is imported, that transcript is empty. The programme and year you enter are shown as you typed them and are not checked against SDU.',
      )
      expect(studies.queryByText(/^Saving this links/)).not.toBeInTheDocument()
      expect(
        studies.getByRole('link', { name: 'See your profile and transcript' }),
      ).toHaveAttribute('href', '/profile')
    })

    it('saves programme and year', async () => {
      const user = await renderPage()
      const studies = section('Studies')
      const program = await studies.findByLabelText('Program')

      await user.clear(program)
      await user.type(program, 'Computer Science')
      await user.clear(studies.getByLabelText('Year of study'))
      await user.type(studies.getByLabelText('Year of study'), '4')
      await user.click(studies.getByRole('button', { name: 'Save' }))

      expect(api.updateAccountStudies).toHaveBeenCalledWith({
        body: { program: 'Computer Science', year: 4 },
      })
      await waitFor(() =>
        expect(studies.getAllByRole('status').map((node) => node.textContent)).toContain(
          'Studies saved',
        ),
      )
      expect(studies.getByRole('button', { name: 'Save' })).toBeDisabled()
    })

    it('validates the year range and the programme length', async () => {
      const user = await renderPage()
      const studies = section('Studies')
      const program = await studies.findByLabelText('Program')
      const year = studies.getByLabelText('Year of study')

      await user.clear(program)
      await user.type(program, 'X')
      await user.clear(year)
      await user.type(year, '7')
      await user.click(studies.getByRole('button', { name: 'Save' }))

      expect(program).toHaveAccessibleDescription(
        'Enter your programme as you would recognise it on your profile.',
      )
      expect(year).toHaveAccessibleDescription(
        'Enter your year of study as a whole number between 1 and 6.',
      )
      expectFocused(program)
      expect(api.updateAccountStudies).not.toHaveBeenCalled()
    })

    it('a save refreshes the profile, which another screen may be showing', async () => {
      const user = await renderPage({ withProfile: true })
      expect(await screen.findByText('Profile programme: Information Systems')).toBeInTheDocument()
      const studies = section('Studies')
      const program = await studies.findByLabelText('Program')

      await user.clear(program)
      await user.type(program, 'Computer Science')
      await user.click(studies.getByRole('button', { name: 'Save' }))

      expect(await screen.findByText('Profile programme: Computer Science')).toBeInTheDocument()
      expect(api.getStudentProfile).toHaveBeenCalledTimes(2)
    })

    it("FastAPI's 422 lands on the field its loc names, verbatim, not in a section alert", async () => {
      api.updateAccountStudies.mockImplementation(() =>
        Promise.resolve({
          error: {
            detail: [{ loc: ['body', 'year'], msg: 'Input should be less than or equal to 6' }],
          },
          response: { ok: false, status: 422 },
        }),
      )
      const user = await renderPage()
      const studies = section('Studies')
      const year = await studies.findByLabelText('Year of study')

      await user.clear(year)
      await user.type(year, '5')
      await user.click(studies.getByRole('button', { name: 'Save' }))

      await waitFor(() =>
        expect(year).toHaveAccessibleDescription('Input should be less than or equal to 6'),
      )
      expectFocused(year)
      expect(studies.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('a load failure says so and offers a retry when one could help', async () => {
      api.getAccountStudies.mockImplementation(() =>
        fail(503, 'data_unavailable', 'The service is temporarily unavailable.'),
      )
      const user = await renderPage()
      const studies = section('Studies')

      const alert = await studies.findByRole('alert')
      expect(alert).toHaveTextContent('Could not load your program and year')
      expect(studies.queryByLabelText('Program')).not.toBeInTheDocument()

      api.getAccountStudies.mockImplementation(() => ok(STUDIES))
      await user.click(studies.getByRole('button', { name: 'Try again' }))
      expect(await studies.findByLabelText('Program')).toHaveValue('Information Systems')
    })
  })
})
