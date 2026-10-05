import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createQueryClient } from '@/api/queryClient'
import type {
  AccountRead,
  BuildTimetableResponse,
  CourseListItemRead,
  RegistrationContextRead,
  SectionRead,
} from '@/api/generated'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { resetSession } from '@/features/auth/session'
import { RegistrationAssistantPage } from '@/pages/RegistrationAssistantPage'
import { ProtectedRoute } from '@/routes/ProtectedRoute'

const api = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  getStudentProfile: vi.fn(),
  logout: vi.fn(),
  getRegistrationContext: vi.fn(),
  listCourses: vi.fn(),
  checkEligibilityForSelection: vi.fn(),
  buildTimetable: vi.fn(),
}))
vi.mock('@/api/generated', () => api)
const ACCOUNT: AccountRead = {
  id: 'a',
  email: 'student@sdu.edu.kz',
  created_at: '2026-01-01T00:00:00Z',
}
const N: SectionRead = {
  id: 'n-04',
  course_code: 'INF271',
  kind: 'N',
  number: '04',
  capacity: 30,
  enrolled: 10,
  free_seats: 20,
  instructor: 'Teacher A',
  slots: [
    { weekday: 'monday', start: '10:35:00', end: '11:25:00', room: 'A101' },
    { weekday: 'friday', start: '14:15:00', end: '15:05:00', room: 'B302' },
  ],
}
const P: SectionRead = {
  ...N,
  id: 'p-15',
  kind: 'P',
  number: '15',
  slots: [{ weekday: 'tuesday', start: '11:10:00', end: '12:00:00' }],
}
const OTHER: SectionRead = {
  ...N,
  id: 'other-03',
  course_code: 'INF361',
  slots: [{ weekday: 'thursday', start: '09:25:00', end: '10:15:00' }],
}
const COURSES: CourseListItemRead[] = [
  { code: 'INF271', title: 'Databases', credits: 6, kind: 'mandatory', sections: [N, P] },
  {
    code: 'INF361',
    title: 'Software Engineering',
    credits: 5,
    kind: 'mandatory',
    sections: [OTHER],
  },
]
const CONTEXT: RegistrationContextRead = {
  source: 'fixture',
  prerequisites_known: true,
  missing_data: [],
  section_count: 3,
  offered_courses: COURSES.map(({ sections: _sections, ...course }) => course),
  preferences: {},
  student: {
    program: 'Information Systems',
    year: 3,
    credit_limit: 30,
    credit_limit_known: true,
    failed_codes: [],
    passed_codes: [],
    interests: [],
    study_plan: ['INF271'],
  },
}
const BUILT: BuildTimetableResponse = {
  found: true,
  combinations_examined: 3,
  search_complete: true,
  search_limit_reached: false,
  timetables: [
    {
      score: 5,
      scores: [
        {
          signal: 'free_day',
          satisfied: true,
          weight: 5,
          contribution: 5,
          detail: 'Wednesday is free.',
        },
      ],
      sections: [N, P],
    },
    {
      score: 3,
      sections: [
        {
          ...N,
          id: 'n-05',
          number: '05',
          slots: [{ weekday: 'wednesday', start: '09:45:00', end: '10:35:00' }],
        },
        P,
      ],
    },
  ],
}
function ok<T>(data: T, status = 200) {
  return { data, response: { ok: true, status } }
}
function failed(message: string, status = 503, code = 'data_unavailable') {
  return { error: { error: { code, message } }, response: { ok: false, status } }
}
function deferred<T>() {
  let resolve: (value: T) => void = () => {
    throw new Error('Promise not initialized')
  }
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
async function renderPage() {
  const sessionEnded = vi.fn()
  const queryClient = createQueryClient(sessionEnded)
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } })
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<ProtectedRoute />}>
              <Route path="/" element={<RegistrationAssistantPage />} />
            </Route>
            <Route path="/login" element={<h1>Logged out</h1>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
  await screen.findByRole('heading', { level: 2, name: 'Registration planner' })
  return { queryClient, sessionEnded }
}
async function selectAndBuild() {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('checkbox', { name: /INF271 · Databases/ }))
  await user.click(screen.getByRole('button', { name: 'Check and build timetable' }))
  return user
}
beforeEach(() => {
  vi.resetAllMocks()
  window.localStorage.clear()
  Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true, configurable: true })
  api.getCurrentAccount.mockResolvedValue(ok(ACCOUNT))
  api.getRegistrationContext.mockResolvedValue(ok(CONTEXT))
  api.listCourses.mockResolvedValue(ok({ items: COURSES, offset: 0, limit: 20, total: 2 }))
  api.checkEligibilityForSelection.mockImplementation(
    ({ body }: { body: { course_codes: string[] } }) =>
      Promise.resolve(
        ok({
          results: body.course_codes.map((course_code) => ({
            course_code,
            eligible: true,
            complete: true,
            reasons: [],
          })),
        }),
      ),
  )
  api.buildTimetable.mockResolvedValue(ok(BUILT))
  api.getStudentProfile.mockResolvedValue(
    ok({
      program: 'Information Systems',
      year: 3,
      credit_limit: 30,
      earned_credits: 0,
      passed_count: 0,
      failed_count: 0,
      completed: [],
      unknown_codes: [],
    }),
  )
  api.logout.mockResolvedValue(ok(null, 204))
})
afterEach(() => vi.restoreAllMocks())

describe('registration planner using deterministic APIs', () => {
  it('shows source and catalog loading states until each independent request settles', async () => {
    const pendingContext = deferred<ReturnType<typeof ok<RegistrationContextRead>>>()
    const pendingCatalog =
      deferred<
        ReturnType<
          typeof ok<{ items: CourseListItemRead[]; offset: number; limit: number; total: number }>
        >
      >()
    api.getRegistrationContext.mockReturnValueOnce(pendingContext.promise)
    api.listCourses.mockReturnValueOnce(pendingCatalog.promise)
    await renderPage()
    expect(screen.getByLabelText('Loading registration data')).toHaveAttribute('aria-busy', 'true')
    expect(api.listCourses).not.toHaveBeenCalled()
    await act(async () => pendingContext.resolve(ok(CONTEXT)))
    expect(await screen.findByLabelText('Loading offered courses')).toHaveAttribute(
      'aria-busy',
      'true',
    )
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check and build timetable' })).toBeDisabled()
    await act(async () =>
      pendingCatalog.resolve(ok({ items: COURSES, offset: 0, limit: 20, total: 2 })),
    )
    expect(await screen.findByRole('checkbox', { name: /Databases/ })).toBeInTheDocument()
  })
  it('explains an empty catalog without invented courses and disables checking an empty selection', async () => {
    api.listCourses.mockResolvedValue(ok({ items: [], offset: 0, limit: 20, total: 0 }))
    await renderPage()
    expect(
      await screen.findByText(/No courses are offered in the current catalog/),
    ).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check and build timetable' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Refresh registration data' })).toBeEnabled()
  })
  it('explains an empty server search and restores the catalog through Clear search', async () => {
    api.listCourses.mockImplementation(({ query }: { query: { search?: string } }) =>
      Promise.resolve(
        ok({
          items: query.search ? [] : COURSES,
          offset: 0,
          limit: 20,
          total: query.search ? 0 : 2,
        }),
      ),
    )
    await renderPage()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Search courses'), 'unknown')
    await user.click(screen.getByRole('button', { name: 'Search' }))
    expect(await screen.findByText(/No offered courses match this search/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(await screen.findByRole('checkbox', { name: /Databases/ })).toBeInTheDocument()
    expect(screen.getByLabelText('Search courses')).toHaveValue('')
  })
  it('retries a catalog failure while retaining the source and avoiding any checks', async () => {
    api.listCourses.mockResolvedValueOnce(failed('Catalog service is unavailable.'))
    await renderPage()
    expect(await screen.findByText('Could not load courses')).toBeInTheDocument()
    expect(screen.getByText('Synthetic fixture data')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('checkbox', { name: /Databases/ })).toBeInTheDocument()
    expect(api.listCourses).toHaveBeenCalledTimes(2)
    expect(api.checkEligibilityForSelection).not.toHaveBeenCalled()
    expect(api.buildTimetable).not.toHaveBeenCalled()
  })
  it('keeps timetable errors independent of academic checks and retries only the search', async () => {
    api.buildTimetable.mockResolvedValueOnce(failed('Timetable search is unavailable.'))
    await renderPage()
    const user = await selectAndBuild()
    expect(await screen.findByText('Could not build timetables')).toBeInTheDocument()
    expect(await screen.findByText('Eligible')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /Option 1/ })).not.toBeInTheDocument()
    const pending = deferred<ReturnType<typeof ok<BuildTimetableResponse>>>()
    api.buildTimetable.mockReturnValueOnce(pending.promise)
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByLabelText('Building timetable options')).toHaveAttribute(
      'aria-busy',
      'true',
    )
    expect(screen.getByText('Eligible')).toBeInTheDocument()
    expect(screen.getByText('Conflicts').nextElementSibling).toHaveTextContent('Not checked')
    await act(async () => pending.resolve(ok(BUILT)))
    expect(await screen.findByRole('radio', { name: /Option 1/ })).toBeInTheDocument()
    expect(api.buildTimetable).toHaveBeenCalledTimes(2)
    expect(api.checkEligibilityForSelection).toHaveBeenCalledOnce()
  })
  it('loads source and actual catalog, with no canned chat or invented selection', async () => {
    await renderPage()
    expect(await screen.findByText('Synthetic fixture data')).toBeInTheDocument()
    expect(await screen.findByRole('checkbox', { name: /Databases/ })).not.toBeChecked()
    expect(screen.getByText(/2 offered courses · 3 sections/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check and build timetable' })).toBeDisabled()
    expect(screen.getByText('Choose at least one course to check and build.')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Ask BYTAN…')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New chat' })).not.toBeInTheDocument()
    expect(screen.queryByText(/I found 3 required courses/)).not.toBeInTheDocument()
    expect(api.checkEligibilityForSelection).not.toHaveBeenCalled()
    expect(api.buildTimetable).not.toHaveBeenCalled()
    expect(api.getRegistrationContext).toHaveBeenCalledWith({ signal: expect.any(AbortSignal) })
  })
  it('checks selected courses, compares real section combinations and shows every exact meeting', async () => {
    await renderPage()
    const user = await selectAndBuild()
    expect(await screen.findByText('Eligible')).toBeInTheDocument()
    expect(await screen.findByRole('radio', { name: /Option 1/ })).toBeChecked()
    expect(api.checkEligibilityForSelection).toHaveBeenCalledWith({
      body: { course_codes: ['INF271'] },
      signal: expect.any(AbortSignal),
    })
    expect(api.buildTimetable).toHaveBeenCalledWith({
      body: { course_codes: ['INF271'], limit: 5 },
      signal: expect.any(AbortSignal),
    })
    expect(screen.getByText('Wednesday is free.')).toBeInTheDocument()
    const schedule = within(screen.getByRole('region', { name: 'Semester schedule' }))
    expect(schedule.getByRole('list', { name: 'Monday' })).toHaveTextContent('10:35–11:25')
    expect(schedule.getByRole('list', { name: 'Friday' })).toHaveTextContent('14:15–15:05')
    expect(schedule.getByRole('list', { name: 'Tuesday' })).toHaveTextContent('11:10–12:00')
    expect(schedule.getByText('Returned timetable · 2 sections · 3 meetings')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /Option 2/ }))
    expect(schedule.getByRole('list', { name: 'Wednesday' })).toHaveTextContent('09:45–10:35')
    expect(
      within(schedule.getByRole('list', { name: 'Monday' })).queryByRole('listitem'),
    ).toBeNull()
    expect(screen.queryByText(/semester is complete|ready to register/i)).not.toBeInTheDocument()
  })
  it('keeps missing SDU policy data separate from a feasible timetable', async () => {
    api.getRegistrationContext.mockResolvedValue(
      ok({
        ...CONTEXT,
        source: 'sdu',
        prerequisites_known: false,
        missing_data: [
          { field: 'prerequisites', message: 'Prerequisite rules are not supplied by SDU.' },
        ],
      }),
    )
    api.checkEligibilityForSelection.mockResolvedValue(
      ok({
        results: [
          {
            course_code: 'INF271',
            eligible: false,
            complete: false,
            reasons: [
              {
                code: 'data_unavailable',
                blocking: true,
                message: 'The semester credit limit is unknown.',
              },
            ],
          },
        ],
      }),
    )
    await renderPage()
    await selectAndBuild()
    expect(await screen.findByText('SDU Platform data')).toBeInTheDocument()
    expect(screen.getByText('Prerequisite rules are not supplied by SDU.')).toBeInTheDocument()
    expect(await screen.findByText('Needs data')).toBeInTheDocument()
    expect(screen.getByText('The semester credit limit is unknown.')).toBeInTheDocument()
    expect(await screen.findByRole('radio', { name: /Option 1/ })).toBeInTheDocument()
    expect(screen.queryByText('Locked')).not.toBeInTheDocument()
    expect(screen.queryByText('Eligible')).not.toBeInTheDocument()
    expect(screen.getByText(/Academic eligibility is checked separately/)).toBeInTheDocument()
  })
  it('renders a known academic blocker without claiming an impossible timetable', async () => {
    api.checkEligibilityForSelection.mockResolvedValue(
      ok({
        results: [
          {
            course_code: 'INF271',
            eligible: false,
            complete: true,
            reasons: [
              {
                code: 'missing_prerequisite',
                blocking: true,
                message: 'You have not passed INF151 (Programming).',
              },
            ],
          },
        ],
      }),
    )
    await renderPage()
    await selectAndBuild()
    expect(await screen.findByText('Locked')).toBeInTheDocument()
    expect(screen.getByText('You have not passed INF151 (Programming).')).toBeInTheDocument()
    expect(await screen.findByRole('radio', { name: /Option 1/ })).toBeInTheDocument()
  })
  it('distinguishes an unfinished search from a proven failure', async () => {
    api.buildTimetable.mockResolvedValue(
      ok({
        found: false,
        timetables: [],
        combinations_examined: 30,
        search_complete: false,
        search_limit_reached: true,
      }),
    )
    await renderPage()
    await selectAndBuild()
    expect(await screen.findByText('Search limit reached')).toBeInTheDocument()
    expect(screen.getByText(/does not prove that no timetable exists/)).toBeInTheDocument()
    expect(screen.queryByText(/No feasible timetable was found/)).not.toBeInTheDocument()
  })
  it('explains no-solution responses with server blocking pairs and unavailable courses', async () => {
    api.buildTimetable.mockResolvedValue(
      ok({
        found: false,
        combinations_examined: 3,
        search_complete: true,
        unavailable_courses: ['INF271'],
        blocking_pairs: [
          {
            first_course: 'INF271',
            second_course: 'INF361',
            first_section_id: 'n-04',
            second_section_id: 'other-03',
            explanation: 'All INF271 lecture sections overlap with INF361 practice.',
          },
        ],
      }),
    )
    await renderPage()
    await selectAndBuild()
    expect(await screen.findByText(/No feasible timetable was found/)).toBeInTheDocument()
    expect(screen.getByText(/Unavailable courses: INF271/)).toBeInTheDocument()
    expect(
      screen.getByText('All INF271 lecture sections overlap with INF361 practice.'),
    ).toBeInTheDocument()
  })
  it('warns that valid results from a bounded search have no proven best ranking', async () => {
    api.buildTimetable.mockResolvedValue(
      ok({ ...BUILT, search_complete: false, search_limit_reached: true }),
    )
    await renderPage()
    await selectAndBuild()
    expect(await screen.findByText(/stopped before proving the best ranking/)).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Option 1/ })).toBeInTheDocument()
  })
  it('keeps an academic request error independent and retries only that request', async () => {
    api.checkEligibilityForSelection.mockResolvedValue(failed('Academic data service unavailable.'))
    await renderPage()
    const user = await selectAndBuild()
    expect(await screen.findByText('Academic checks unavailable')).toBeInTheDocument()
    expect(await screen.findByRole('radio', { name: /Option 1/ })).toBeInTheDocument()
    api.checkEligibilityForSelection.mockResolvedValue(
      ok({ results: [{ course_code: 'INF271', eligible: true }] }),
    )
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Eligible')).toBeInTheDocument()
    expect(api.checkEligibilityForSelection).toHaveBeenCalledTimes(2)
    expect(api.buildTimetable).toHaveBeenCalledOnce()
  })
  it('offers retry for a failed context and never falls back to a synthetic catalog', async () => {
    api.getRegistrationContext.mockResolvedValueOnce(failed('SDU data temporarily unavailable.'))
    await renderPage()
    expect(await screen.findByText('Could not load registration data')).toBeInTheDocument()
    expect(api.listCourses).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('checkbox', { name: /Databases/ })).toBeInTheDocument()
  })
  it('preserves selected courses across server search and pagination', async () => {
    api.listCourses.mockImplementation(
      ({ query }: { query: { search?: string; offset: number } }) =>
        Promise.resolve(
          ok({
            items: query.search || query.offset ? COURSES.slice(1) : COURSES.slice(0, 1),
            offset: query.offset,
            limit: 20,
            total: query.search ? 1 : 21,
          }),
        ),
    )
    await renderPage()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('checkbox', { name: /Databases/ }))
    await user.click(screen.getByRole('button', { name: 'Next courses' }))
    expect(
      await screen.findByRole('checkbox', { name: /Software Engineering/ }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove INF271' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('Search courses'), 'INF361')
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await screen.findByText(/1 catalog courses matching/)
    expect(api.listCourses).toHaveBeenLastCalledWith({
      query: { search: 'INF361', offset: 0, limit: 20 },
      signal: expect.any(AbortSignal),
    })
    expect(screen.getByRole('heading', { name: 'Selected courses (1)' })).toBeInTheDocument()
  })
  it('discards results when selection changes and ignores late responses from the old plan', async () => {
    const pending = deferred<ReturnType<typeof ok<BuildTimetableResponse>>>()
    api.buildTimetable.mockReturnValueOnce(pending.promise)
    await renderPage()
    const user = await selectAndBuild()
    const oldCall = api.buildTimetable.mock.calls[0]?.[0] as { signal: AbortSignal }
    expect(screen.getByRole('button', { name: 'Check and build timetable' })).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /Software Engineering/ }))
    expect(oldCall.signal.aborted).toBe(true)
    expect(screen.queryByRole('heading', { name: 'Timetable options' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Check and build timetable' }))
    expect(await screen.findByRole('radio', { name: /Option 1/ })).toBeInTheDocument()
    await act(async () => pending.resolve(ok({ found: false, combinations_examined: 1 })))
    expect(screen.getByRole('radio', { name: /Option 1/ })).toBeInTheDocument()
    expect(screen.queryByText(/No feasible timetable was found/)).not.toBeInTheDocument()
    expect(api.buildTimetable).toHaveBeenLastCalledWith({
      body: { course_codes: ['INF271', 'INF361'], limit: 5 },
      signal: expect.any(AbortSignal),
    })
  })
  it('clears selection and pending plan responses when the principal changes', async () => {
    const pending = deferred<ReturnType<typeof ok<BuildTimetableResponse>>>()
    api.buildTimetable.mockReturnValueOnce(pending.promise)
    const { queryClient } = await renderPage()
    await selectAndBuild()
    await act(async () =>
      resetSession(queryClient, { ...ACCOUNT, id: 'b', email: 'second@sdu.edu.kz' }),
    )
    expect(await screen.findByRole('heading', { name: 'Selected courses (0)' })).toBeInTheDocument()
    expect(await screen.findByRole('checkbox', { name: /Databases/ })).not.toBeChecked()
    await act(async () => pending.resolve(ok(BUILT)))
    expect(screen.queryByRole('radio', { name: /Option 1/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove INF271' })).not.toBeInTheDocument()
    expect(api.getRegistrationContext).toHaveBeenCalledTimes(2)
  })
  it('hides previous results while changed profile data refreshes the registration context', async () => {
    const { queryClient } = await renderPage()
    await selectAndBuild()
    await screen.findByRole('radio', { name: /Option 1/ })
    const pending = deferred<ReturnType<typeof ok<RegistrationContextRead>>>()
    api.getRegistrationContext.mockReturnValueOnce(pending.promise)
    let refresh: Promise<void> = Promise.resolve()
    await act(async () => {
      refresh = queryClient.invalidateQueries({ queryKey: ['registration', ACCOUNT.id, 'context'] })
    })
    expect(await screen.findByLabelText('Loading registration data')).toHaveAttribute(
      'aria-busy',
      'true',
    )
    expect(screen.queryByRole('radio', { name: /Option 1/ })).not.toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Monday' })).queryByRole('listitem')).toBeNull()
    await act(async () => {
      pending.resolve(ok({ ...CONTEXT, source: 'stored' }))
      await refresh
    })
    expect(await screen.findByText('Saved BYTAN profile · fixture catalog')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /Option 1/ })).not.toBeInTheDocument()
  })
  it('refreshing data clears old results and reloads the source', async () => {
    await renderPage()
    const user = await selectAndBuild()
    await screen.findByRole('radio', { name: /Option 1/ })
    api.getRegistrationContext.mockResolvedValue(ok({ ...CONTEXT, source: 'stored' }))
    await user.click(screen.getByRole('button', { name: 'Refresh registration data' }))
    expect(await screen.findByText('Saved BYTAN profile · fixture catalog')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /Option 1/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove INF271' })).toBeInTheDocument()
  })
  it('keeps account/profile controls and the current selection when the modal closes', async () => {
    await renderPage()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('checkbox', { name: /Databases/ }))
    await user.click(screen.getByRole('button', { name: /Your account/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Profile' }))
    expect(
      await screen.findByRole('dialog', { name: 'Your profile and settings' }),
    ).toBeInTheDocument()
    expect(await screen.findByText('Information Systems')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.getByRole('checkbox', { name: /Databases/ })).toBeChecked()
  })
  it('logout clears cached student data and cancels pending timetable results', async () => {
    const pending = deferred<ReturnType<typeof ok<BuildTimetableResponse>>>()
    api.buildTimetable.mockReturnValueOnce(pending.promise)
    const { queryClient } = await renderPage()
    const user = await selectAndBuild()
    await user.click(screen.getByRole('button', { name: /Your account/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Log out' }))
    expect(await screen.findByRole('heading', { name: 'Logged out' })).toBeInTheDocument()
    await act(async () => pending.resolve(ok(BUILT)))
    expect(queryClient.getQueryCache().findAll({ queryKey: ['registration'] })).toHaveLength(0)
    expect(screen.queryByRole('region', { name: 'Semester schedule' })).not.toBeInTheDocument()
  })
  it('uses the global SDU session error handler', async () => {
    api.getRegistrationContext.mockResolvedValue(
      failed('SDU session ended.', 401, 'sdu_session_expired'),
    )
    const { sessionEnded } = await renderPage()
    await screen.findByText('Could not load registration data')
    expect(sessionEnded).toHaveBeenCalledWith('sdu_session_expired')
    expect(api.listCourses).not.toHaveBeenCalled()
  })
  it('keeps selection and keyboard focus while switching mobile planner/schedule panes', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 360, writable: true })
    await renderPage()
    const user = await selectAndBuild()
    await screen.findByRole('radio', { name: /Option 1/ })
    expect(screen.queryByRole('region', { name: 'Semester schedule' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Open schedule' }))
    expect(screen.getByRole('heading', { name: 'Semester schedule' })).toHaveFocus()
    expect(screen.getByRole('region', { name: 'Monday' })).toHaveTextContent('10:35–11:25')
    await user.click(screen.getByRole('button', { name: 'Collapse schedule' }))
    expect(screen.getByRole('heading', { level: 2, name: 'Registration planner' })).toHaveFocus()
    expect(screen.getByRole('checkbox', { name: /Databases/ })).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Open navigation' }))
    expect(screen.getByRole('button', { name: /Your account/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reset plan' }))
    expect(screen.getByRole('heading', { name: 'Selected courses (0)' })).toBeInTheDocument()
  })
})
