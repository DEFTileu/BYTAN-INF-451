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
import { AccountSettings } from '@/features/account/AccountSettings'

const api = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  getAccountStudies: vi.fn(),
  getStudentProfile: vi.fn(),
  updateAccountName: vi.fn(),
  updateAccountEmail: vi.fn(),
  updateAccountStudies: vi.fn(),
}))

// The generated client is the API boundary: everything above it — hooks, cache, components — is
// the real code under test.
vi.mock('@/api/generated', () => api)

const EMAIL = 'student@sdu.edu.kz'
const FAKE_PASSWORD = 'FAKE_password_1'
const FAKE_WRONG_PASSWORD = 'FAKE_wrong_password'
const FAKE_SDU_NAME = 'FAKE Student Name'

const STUDIES: StudentStudiesRead = {
  program: 'Information Systems',
  year: 3,
  credit_limit: 30,
  source: 'bytan',
  editable: true,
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
 * Another screen reading the profile at the same time — the Profile tab's own query, mounted, so a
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
        {/* The settings tab of the profile dialog, over the assistant as the account menu opens it. */}
        <MemoryRouter initialEntries={['/?panel=settings']}>
          <Routes>
            <Route
              path="/"
              element={
                <>
                  <MenuFromSession />
                  {withProfile ? <ProfileProgramme /> : null}
                  <AccountSettings />
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
  // The session resolves first (in the app, `ProtectedRoute` guarantees it before this renders).
  await screen.findByRole('region', { name: 'Name' })
  return user
}

function section(name: 'Name' | 'Email' | 'Studies') {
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
    profile_source: 'bytan',
    profile_editable: true,
  }
  api.getCurrentAccount.mockImplementation(() => ok(serverAccount))
  serverStudies = STUDIES
  api.getAccountStudies.mockImplementation(() => ok(serverStudies))
  // The profile now reads the linked student, so it follows whatever studies were saved.
  api.getStudentProfile.mockImplementation(() =>
    ok({
      program: serverStudies?.program ?? 'Unlinked',
      year: serverStudies?.year ?? 1,
      credit_limit: serverStudies?.credit_limit ?? null,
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
  api.updateAccountStudies.mockImplementation(({ body }) => {
    serverStudies = { ...body, credit_limit: 30 }
    return ok(serverStudies)
  })
})

describe('AccountSettings', () => {
  it('default: three sections in order, no password section, and every Save says why it is off', async () => {
    await renderPage()

    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(['Name', 'Email', 'Studies'])

    await screen.findByDisplayValue('Information Systems')
    for (const name of ['Name', 'Email', 'Studies'] as const) {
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
      await user.type(email.getByLabelText('Current password'), FAKE_PASSWORD)
      await user.click(email.getByRole('button', { name: 'Save' }))

      expect(api.updateAccountEmail).toHaveBeenCalledWith({
        body: { email: 'new.address@sdu.edu.kz', current_password: FAKE_PASSWORD },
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
      await user.type(email.getByLabelText('Current password'), FAKE_PASSWORD)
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
      expect(email.getByLabelText('Current password')).toHaveValue(FAKE_PASSWORD)
    })

    it('a wrong current password lands on the Current password field', async () => {
      api.updateAccountEmail.mockImplementation(() =>
        fail(401, 'invalid_credentials', 'Incorrect email or password.'),
      )
      const user = await renderPage()
      const email = section('Email')

      await user.clear(email.getByLabelText('New email'))
      await user.type(email.getByLabelText('New email'), 'new@sdu.edu.kz')
      await user.type(email.getByLabelText('Current password'), FAKE_WRONG_PASSWORD)
      await user.click(email.getByRole('button', { name: 'Save' }))

      const password = email.getByLabelText('Current password')
      await waitFor(() =>
        expect(password).toHaveAccessibleDescription('That is not your current password.'),
      )
      expectFocused(password)
      expect(email.getByLabelText('New email')).not.toHaveAttribute('aria-invalid')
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
      ).toHaveAttribute('href', '/?panel=profile')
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
  describe('an account from SDU Platform', () => {
    beforeEach(() => {
      serverAccount = {
        ...serverAccount,
        first_name: FAKE_SDU_NAME,
        last_name: null,
        profile_source: 'sdu_platform',
        profile_editable: false,
      }
      serverStudies = {
        program: 'Information Systems',
        year: 2,
        credit_limit: null,
        source: 'sdu_platform',
        editable: false,
      }
    })

    it('shows name and email as read-only values, with no inputs and no Save', async () => {
      await renderPage()

      const name = section('Name')
      expect(name.getByText(FAKE_SDU_NAME)).toBeInTheDocument()
      expect(name.getByText('From SDU Platform')).toBeInTheDocument()
      const email = section('Email')
      expect(email.getByText(EMAIL)).toBeInTheDocument()
      expect(email.getByText('From SDU Platform')).toBeInTheDocument()

      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
      expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    })

    it('shows program and year read-only, and hides a null credit limit', async () => {
      await renderPage()
      const studies = section('Studies')

      expect(await studies.findByText('Information Systems')).toBeInTheDocument()
      expect(studies.getByText('2')).toBeInTheDocument()
      expect(studies.getByText('From SDU Platform')).toBeInTheDocument()
      expect(studies.queryByText('Credit limit')).not.toBeInTheDocument()
      expect(studies.queryByRole('textbox')).not.toBeInTheDocument()
      expect(studies.queryByRole('spinbutton')).not.toBeInTheDocument()
      expect(studies.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
      expect(api.getAccountStudies).not.toHaveBeenCalled()
    })

    it('omits the unused credit limit even when SDU provides one', async () => {
      serverStudies = {
        program: 'Information Systems',
        year: 2,
        credit_limit: 24,
        source: 'sdu_platform',
        editable: false,
      }
      await renderPage()

      expect(await section('Studies').findByText('Information Systems')).toBeInTheDocument()
      expect(section('Studies').queryByText('Credit limit')).not.toBeInTheDocument()
      expect(section('Studies').queryByText('24 credits per semester')).not.toBeInTheDocument()
    })

    it('shows an absent program from the profile as unknown', async () => {
      api.getStudentProfile.mockImplementation(() =>
        ok({
          program: null,
          year: 2,
          credit_limit: null,
          earned_credits: 0,
          passed_count: 0,
          failed_count: 0,
          completed: [],
          unknown_codes: [],
        }),
      )
      await renderPage()

      expect(
        await section('Studies').findByText('Not provided by SDU Platform'),
      ).toBeInTheDocument()
      expect(section('Studies').getByText('2')).toBeInTheDocument()
    })

    it('shows a profile load failure and retries the same query', async () => {
      api.getStudentProfile.mockImplementation(() =>
        fail(503, 'data_unavailable', 'The service is temporarily unavailable.'),
      )
      const user = await renderPage()
      const studies = section('Studies')
      expect(await studies.findByRole('alert')).toHaveTextContent(
        'Could not load your program and year',
      )
      api.getStudentProfile.mockImplementation(() =>
        ok({
          program: 'Information Systems',
          year: 2,
          credit_limit: null,
          earned_credits: 0,
          passed_count: 0,
          failed_count: 0,
          completed: [],
          unknown_codes: [],
        }),
      )
      await user.click(studies.getByRole('button', { name: 'Try again' }))
      expect(await studies.findByText('Information Systems')).toBeInTheDocument()
      expect(api.getAccountStudies).not.toHaveBeenCalled()
    })
  })

  it('an e-mail account keeps editable name and studies', async () => {
    await renderPage()

    expect(section('Name').getByLabelText('First name')).toBeEnabled()
    expect(await section('Studies').findByLabelText('Program')).toBeEnabled()
    expect(screen.queryByText('From SDU Platform')).not.toBeInTheDocument()
  })

  it('a 409 sdu_profile_read_only is a plain message, not the server text', async () => {
    api.updateAccountName.mockImplementation(() =>
      fail(409, 'sdu_profile_read_only', 'raw backend wording'),
    )
    const user = await renderPage()
    const name = section('Name')

    await user.type(name.getByLabelText('First name'), 'Aigerim')
    await user.click(name.getByRole('button', { name: 'Save' }))

    const alert = await name.findByRole('alert')
    expect(alert).toHaveTextContent(
      'Your name and studies come from SDU Platform and cannot be changed in BYTAN.',
    )
    expect(alert).not.toHaveTextContent('raw backend wording')
  })
})
