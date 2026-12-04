import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useRoutes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'

import type {
  CatalogFilters,
  CatalogNotice,
  Course,
  Me,
  Section,
  SectionKind,
  Weekday,
} from '@/api/types'
import { AuthContext } from '@/features/auth/authContext'
import { ME } from '@/features/chat/fixtures'
import { routes } from '@/routes'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

function section(
  id: string,
  kind: SectionKind,
  weekday: Weekday,
  time: [string, string],
  seats: number,
  more: Partial<Section> = {},
): Section {
  const [code = '', rest = ''] = id.split('-')
  return {
    id,
    course_code: code,
    kind,
    number: rest.slice(0, 2),
    instructor: 'Dr. A. Bolat',
    capacity: 30,
    enrolled: 30 - seats,
    seats_left: seats,
    slots: [{ weekday, start: time[0], end: time[1], room: 'A-205' }],
    ...more,
  }
}

const course = (
  code: string,
  title: string,
  credits: number,
  kind: Course['kind'],
  department: string,
  sections: Section[],
): Course => ({
  code,
  title,
  credits,
  kind,
  department,
  requires: [],
  corequires: [],
  prerequisites_known: true,
  semester: 5,
  sections,
})

const COURSES: Course[] = [
  {
    ...course('HUM351', 'Ethics of Data', 3, 'elective', 'Humanities', [
      section('HUM351-01N', 'lecture', 'mon', ['12:30', '13:20'], 35, { capacity: 40 }),
    ]),
    elective_group: 'Humanities elective',
  },
  course('INF352', 'Operating Systems', 5, 'mandatory', 'Computer Science', [
    section('INF352-01N', 'lecture', 'tue', ['13:30', '15:20'], 18),
    section('INF352-01P', 'practice', 'mon', ['14:30', '15:20'], 0, { instructor: 'B. Aidos' }),
    section('INF352-01L', 'lab', 'mon', ['15:30', '17:20'], 0, {
      capacity: 0,
      slots: [],
      instructor: '',
    }),
  ]),
  course('MAT351', 'Numerical Methods', 4, 'mandatory', 'Mathematics', []),
]

const FILTERS: CatalogFilters = {
  credits: [3, 4, 5],
  weekdays: ['mon', 'tue'],
  kinds: ['mandatory', 'elective'],
  departments: ['Computer Science', 'Humanities', 'Mathematics'],
  elective_groups: ['Humanities elective'],
}

/** A stand-in for GET /api/catalog. The real rules are the server's and are tested there. */
function start({
  courses = COURSES,
  filters = FILTERS,
  account = ME,
  failFirst = false,
  notices = [],
}: {
  courses?: Course[]
  filters?: CatalogFilters
  account?: Me
  failFirst?: boolean
  /** One entry per answer; the last one repeats. */
  notices?: CatalogNotice[][]
} = {}) {
  let failing = failFirst
  const pending = [...notices]
  const asked: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (raw: string) => {
      const { pathname, search, searchParams: p } = new URL(raw, 'http://localhost')
      if (pathname !== '/api/catalog') return json({}, 404)
      asked.push(pathname + search)
      if (failing) {
        failing = false
        return json({ error: 'sdu_unavailable', message: 'SDU is not answering right now.' }, 502)
      }
      const q = (p.get('q') ?? '').toLowerCase()
      const found = courses.filter(
        (c) =>
          `${c.code} ${c.title}`.toLowerCase().includes(q) &&
          (!p.get('credits') || c.credits === Number(p.get('credits'))) &&
          (!p.get('kind') || c.kind === p.get('kind')) &&
          (!p.get('department') || c.department === p.get('department')) &&
          (!p.get('elective_group') || c.elective_group === p.get('elective_group')) &&
          (!p.get('weekday') ||
            c.sections.some((s) => s.slots.some((slot) => slot.weekday === p.get('weekday')))),
      )
      return json({
        program: 'Information Systems',
        total: courses.length,
        courses: found,
        filters,
        notices: (pending.length > 1 ? pending.shift() : pending[0]) ?? [],
      })
    }),
  )
  function App() {
    return useRoutes(routes)
  }
  render(
    <AuthContext.Provider value={{ account, isLoading: false, isAuthenticated: true }}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={['/catalog']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  )
  return { asked }
}

const card = (name: RegExp) => screen.findByRole('article', { name })
const row = (within_: HTMLElement, label: string) => {
  const item = within(within_).getByText(label).closest('li')
  if (!item) throw new Error(`no section row ${label}`)
  return item
}

afterEach(() => vi.unstubAllGlobals())

it('lists every offered course with its code, title, credits and sections', async () => {
  start()
  const os = await card(/Operating Systems/)
  expect(os).toHaveAccessibleName('INF352 Operating Systems')
  expect(within(os).getByText('5 credits · Computer Science · semester 5')).toBeInTheDocument()
  expect(within(os).getByText('Mandatory')).toBeInTheDocument()
  expect(within(os).getByRole('heading', { name: 'Lectures' })).toBeInTheDocument()
  const lecture = row(os, '01-N')
  expect(lecture).toHaveTextContent('Tue 13:30–15:20 · A-205')
  expect(lecture).toHaveTextContent('Dr. A. Bolat')
  expect(lecture).toHaveTextContent('18 of 30 free')

  expect(await card(/Ethics of Data/)).toHaveTextContent('3 credits · Humanities')
  expect(screen.getByRole('status')).toHaveTextContent('3 courses')
  expect(screen.getByText('Program: Information Systems')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Back to planner' })).toHaveAttribute('href', '/')
})

it('says so when a section is full, has no seat count or no time, and when a course has no sections', async () => {
  start()
  const os = await card(/Operating Systems/)
  expect(row(os, '01-P')).toHaveTextContent('Full')
  const lab = row(os, '01-L')
  expect(lab).toHaveTextContent('Time not announced')
  expect(lab).toHaveTextContent('Seats not announced')
  expect(await card(/Numerical Methods/)).toHaveTextContent(
    'No sections are listed for this course right now.',
  )
})

it('filters by credits on the server and says how many courses are shown', async () => {
  const { asked } = start()
  await card(/Operating Systems/)
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Credits' }), '5 credits')
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1 of 3 courses'))
  expect(asked.at(-1)).toBe('/api/catalog?credits=5')
  expect(screen.getByRole('article', { name: /Operating Systems/ })).toBeInTheDocument()
  expect(screen.queryByRole('article', { name: /Ethics of Data/ })).not.toBeInTheDocument()
})

it('combines the weekday filter with the text search', async () => {
  const { asked } = start()
  await card(/Operating Systems/)
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Day' }), 'Monday')
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('2 of 3 courses'))
  await userEvent.type(
    screen.getByRole('searchbox', { name: 'Search by course code or title' }),
    'ethics ',
  )
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1 of 3 courses'))
  expect(asked.at(-1)).toBe('/api/catalog?q=ethics&weekday=mon')
  expect(screen.getByRole('article', { name: /Ethics of Data/ })).toBeInTheDocument()
})

it('explains an empty result and clears the filters from there', async () => {
  start()
  await card(/Operating Systems/)
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Credits' }), '3 credits')
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Type' }), 'Mandatory')
  expect(await screen.findByText('No course matches these filters')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('0 of 3 courses')
  expect(screen.queryByRole('article')).not.toBeInTheDocument()

  const [, inEmptyState] = screen.getAllByRole('button', { name: 'Clear filters' })
  if (!inEmptyState) throw new Error('the empty state offers no way out')
  await userEvent.click(inEmptyState)
  await card(/Numerical Methods/)
  expect(screen.getByRole('status')).toHaveTextContent('3 courses')
  expect(screen.getByRole('combobox', { name: 'Credits' })).toHaveValue('')
  expect(screen.getByRole('searchbox')).toHaveFocus()
  expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
})

it('offers a department filter only when the data has departments', async () => {
  const { asked } = start()
  await card(/Operating Systems/)
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Department' }), 'Mathematics')
  await waitFor(() => expect(asked.at(-1)).toBe('/api/catalog?department=Mathematics'))
})

it('shows no department or elective group filter for a source without them', async () => {
  start({ filters: { ...FILTERS, departments: [], elective_groups: [] } })
  await card(/Operating Systems/)
  expect(screen.getByRole('combobox', { name: 'Day' })).toBeInTheDocument()
  expect(screen.queryByRole('combobox', { name: 'Department' })).not.toBeInTheDocument()
  expect(screen.queryByRole('combobox', { name: 'Elective group' })).not.toBeInTheDocument()
})

it('filters by the elective group the data carries', async () => {
  const { asked } = start()
  await card(/Operating Systems/)
  await userEvent.selectOptions(
    screen.getByRole('combobox', { name: 'Elective group' }),
    'Humanities elective',
  )
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1 of 3 courses'))
  expect(asked.at(-1)).toBe('/api/catalog?elective_group=Humanities+elective')
  expect(screen.getByRole('article', { name: /Ethics of Data/ })).toBeInTheDocument()
})

it('says when part of the list failed to load and asks again on retry', async () => {
  const { asked } = start({ notices: [['electives_unavailable', 'sections_unavailable'], []] })
  await card(/Operating Systems/)
  expect(
    screen.getByText('Some elective options could not be loaded, so courses may be missing.'),
  ).toBeInTheDocument()
  expect(
    screen.getByText('Some sections could not be loaded, so times and seats may be missing.'),
  ).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(screen.queryByText(/could not be loaded/)).not.toBeInTheDocument())
  expect(asked).toEqual(['/api/catalog', '/api/catalog'])
})

it('says when elective options are not listed yet, with nothing to retry', async () => {
  start({ notices: [['electives_not_listed']] })
  await card(/Operating Systems/)
  expect(
    screen.getByText(
      'Elective options are not listed yet. They appear here when registration opens.',
    ),
  ).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
})

it('does not let the search grow past what the server accepts', async () => {
  start()
  await card(/Operating Systems/)
  expect(screen.getByRole('searchbox')).toHaveAttribute('maxlength', '100')
})

it('says when there is nothing to list, without a filter to clear', async () => {
  start({
    courses: [],
    filters: { credits: [], weekdays: [], kinds: [], departments: [], elective_groups: [] },
  })
  expect(await screen.findByText('No courses to show yet')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('0 courses')
  expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
})

it('shows what failed and loads again on retry', async () => {
  start({ failFirst: true })
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('Could not load the course catalog')
  expect(alert).toHaveTextContent('SDU is not answering right now.')
  await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
  expect(await card(/Operating Systems/)).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('speaks the account language', async () => {
  start({ account: { ...ME, language: 'ru' } })
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Каталог курсов' }),
  ).toBeInTheDocument()
  const os = await card(/Operating Systems/)
  expect(os).toHaveTextContent('5 кредитов')
  expect(row(os, '01-N')).toHaveTextContent('вт 13:30–15:20')
  expect(screen.getByRole('combobox', { name: 'День' })).toBeInTheDocument()
})

it('has Kazakh strings of its own', async () => {
  start({ account: { ...ME, language: 'kk' } })
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Курстар каталогы' }),
  ).toBeInTheDocument()
  expect(await card(/Operating Systems/)).toHaveTextContent('5 кредит')
  expect(screen.getByRole('combobox', { name: 'Күн' })).toBeInTheDocument()
})
