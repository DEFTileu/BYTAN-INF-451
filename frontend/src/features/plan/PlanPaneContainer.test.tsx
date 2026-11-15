import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Me, PlanView } from '@/api/types'
import { AuthContext } from '@/features/auth/authContext'
import { ME } from '@/features/chat/fixtures'

import { ELECTIVE_OPTIONS, TERMS, fixture } from './fixtures'
import { PlanPaneContainer } from './PlanPaneContainer'

const MIDWAY = fixture('midway').view as PlanView
const FINALIZED = fixture('finalized').view as PlanView
const at = (view: PlanView, version: number): PlanView => ({ ...view, version })

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** Routes the fake server answers; a test replaces the ones it cares about. */
type Handler = (url: string, init: RequestInit | undefined) => Response | Promise<Response>
let routes: Record<string, Handler>
let fetchMock: ReturnType<typeof vi.fn>

const calls = (prefix: string) =>
  fetchMock.mock.calls.filter(([url]) => String(url).startsWith(prefix)) as [string, RequestInit?][]
const bodyOf = (call: [string, RequestInit?] | undefined) =>
  JSON.parse(String(call?.[1]?.body ?? 'null'))

function renderPane(account: Me = { ...ME, language: 'ru' }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <AuthContext.Provider value={{ account, isLoading: false, isAuthenticated: true }}>
      <QueryClientProvider client={qc}>
        <PlanPaneContainer />
      </QueryClientProvider>
    </AuthContext.Provider>,
  )
}

const removeButton = () => screen.findAllByRole('button', { name: /^Убрать \S+ из плана$/ })

beforeEach(() => {
  window.localStorage.clear()
  routes = {
    '/api/terms': () => reply(TERMS),
    '/api/plan?term=s5': () => reply(at(MIDWAY, 1)),
    '/api/plan?term=s6': () => reply({ ...at(MIDWAY, 4), term: TERMS.terms[1] }),
    '/api/plan?term=s7': () => reply({ ...at(MIDWAY, 8), term: TERMS.terms[2] }),
  }
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const handler = routes[url]
    if (!handler) throw new Error(`unexpected ${init?.method ?? 'GET'} ${url}`)
    return handler(url, init)
  })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('PlanPaneContainer', () => {
  it('loads the default term and its plan, in Russian for any language but English', async () => {
    renderPane({ ...ME, language: 'kk' })
    expect(await screen.findByRole('combobox', { name: 'Семестр' })).toHaveValue('s5')
    expect(calls('/api/terms')).toHaveLength(1)
    expect(calls('/api/plan?term=s5')).toHaveLength(1)
  })

  it('takes the language from the account', async () => {
    renderPane({ ...ME, language: 'en' })
    expect(await screen.findByRole('combobox', { name: 'Semester' })).toBeInTheDocument()
  })

  it('shows the skeleton while loading', async () => {
    routes['/api/plan?term=s5'] = () => new Promise<Response>(() => {})
    renderPane()
    await waitFor(() => expect(calls('/api/plan?term=s5')).toHaveLength(1))
    expect(screen.getByRole('region', { name: 'План семестра' })).toHaveAttribute(
      'aria-busy',
      'true',
    )
  })

  it('remembers the term, and falls back to the default when it is gone', async () => {
    window.localStorage.setItem('bytan.planTerm', 's6')
    renderPane()
    expect(await screen.findByRole('combobox', { name: 'Семестр' })).toHaveValue('s6')
    expect(calls('/api/plan?term=s5')).toHaveLength(0)

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Семестр' }), 's7')
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Семестр' })).toHaveValue('s7'))
    expect(window.localStorage.getItem('bytan.planTerm')).toBe('s7')
    expect(calls('/api/plan?term=s7')).toHaveLength(1)

    cleanup()
    window.localStorage.setItem('bytan.planTerm', 's99')
    renderPane()
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Семестр' })).toHaveValue('s5'))
  })

  it('sends an op with the version it holds, and shows the answer', async () => {
    routes['/api/plan/ops?term=s5'] = () =>
      reply({ view: { ...at(MIDWAY, 2), credits: 3 }, results: [], diff: {} })
    renderPane()
    const [first] = await removeButton()
    await userEvent.click(first as HTMLElement)

    await waitFor(() => expect(calls('/api/plan/ops')).toHaveLength(1))
    const call = calls('/api/plan/ops')[0]
    expect(call?.[1]?.method).toBe('POST')
    expect(bodyOf(call)).toEqual({
      ops: [{ op: 'remove', code: expect.any(String) }],
      expected_version: 1,
    })
    expect(await screen.findByText('3 кр · ориентир 21')).toBeInTheDocument()

    await userEvent.click((await removeButton())[0] as HTMLElement)
    await waitFor(() => expect(calls('/api/plan/ops')).toHaveLength(2))
    expect(bodyOf(calls('/api/plan/ops')[1]).expected_version).toBe(2)
  })

  it('is busy while an operation runs and blocks further ones', async () => {
    let finish: (r: Response) => void = () => {}
    routes['/api/plan/ops?term=s5'] = () => new Promise<Response>((r) => (finish = r))
    renderPane()
    await userEvent.click((await removeButton())[0] as HTMLElement)

    expect(await screen.findByText('Применяю изменение…')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'План семестра' })).toHaveAttribute(
      'aria-busy',
      'true',
    )
    expect(screen.getByRole('combobox', { name: 'Семестр' })).toBeDisabled()

    finish(reply({ view: at(MIDWAY, 2), results: [], diff: {} }))
    await waitFor(() => expect(screen.queryByText('Применяю изменение…')).not.toBeInTheDocument())
    expect(screen.getByRole('combobox', { name: 'Семестр' })).toBeEnabled()
  })

  it('hands the results to the pane, so a refusal is told', async () => {
    routes['/api/plan/ops?term=s5'] = () =>
      reply({
        view: at(MIDWAY, 1),
        results: [
          {
            op: 'remove',
            ref: 'INF351',
            status: 'rejected',
            reason: 'mandatory',
            params: {},
            message: 'mandatory',
            confirm_id: null,
          },
        ],
        diff: {},
      })
    renderPane()
    await userEvent.click((await removeButton())[0] as HTMLElement)
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText('INF351')).toBeInTheDocument()
  })

  it('replaces the plan with the one a 409 carries and says so', async () => {
    routes['/api/plan/ops?term=s5'] = () =>
      reply(
        {
          error: 'version_conflict',
          message: 'The plan changed',
          view: { ...at(MIDWAY, 5), credits: 9 },
        },
        409,
      )
    renderPane()
    await userEvent.click((await removeButton())[0] as HTMLElement)

    expect(await screen.findByText('План изменился, показываю актуальный.')).toBeInTheDocument()
    expect(screen.getByText('9 кр · ориентир 21')).toBeInTheDocument()

    routes['/api/plan/ops?term=s5'] = () => reply({ view: at(MIDWAY, 6), results: [], diff: {} })
    await userEvent.click((await removeButton())[0] as HTMLElement)
    await waitFor(() => expect(calls('/api/plan/ops')).toHaveLength(2))
    expect(bodyOf(calls('/api/plan/ops')[1]).expected_version).toBe(5)
    await waitFor(() =>
      expect(screen.queryByText('План изменился, показываю актуальный.')).not.toBeInTheDocument(),
    )
  })

  it('keeps the plan on screen when an operation fails', async () => {
    routes['/api/plan/ops?term=s5'] = () => reply({ error: 'internal', message: 'boom' }, 500)
    renderPane()
    await userEvent.click((await removeButton())[0] as HTMLElement)
    expect(
      await screen.findByText('Не удалось выполнить действие. Попробуйте ещё раз.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Семестр' })).toBeEnabled()
  })

  it('shows an error with a retry, never a blank pane, when the plan cannot be loaded', async () => {
    routes['/api/plan?term=s5'] = () =>
      reply({ error: 'plan_data_unavailable', message: 'not yet' }, 503)
    renderPane()
    const alert = await screen.findByRole('alert')
    routes['/api/plan?term=s5'] = () => reply(at(MIDWAY, 1))
    await userEvent.click(within(alert).getByRole('button', { name: 'Повторить' }))
    expect(await screen.findByRole('combobox', { name: 'Семестр' })).toBeInTheDocument()
  })

  it('shows the same error when the terms cannot be loaded', async () => {
    routes['/api/terms'] = () => reply({ error: 'internal', message: 'boom' }, 500)
    renderPane()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('loads the options of a slot when it is opened, and again when that failed', async () => {
    const path = '/api/plan/electives/INF3XX?term=s5'
    routes[path] = () => reply({ error: 'internal', message: 'boom' }, 500)
    renderPane()
    await userEvent.click(
      (
        await screen.findAllByRole('button', { name: /^Выбрать вариант для слота/ })
      )[0] as HTMLElement,
    )
    await waitFor(() => expect(calls('/api/plan/electives')).toHaveLength(1))

    routes[path] = () => reply(ELECTIVE_OPTIONS)
    await userEvent.click(await screen.findByRole('button', { name: 'Повторить' }))
    await waitFor(() => expect(calls('/api/plan/electives')).toHaveLength(2))
    expect(await screen.findByText(ELECTIVE_OPTIONS.ranked[0]?.title ?? '')).toBeInTheDocument()
  })

  it('ticks the checklist at once and sends the whole set', async () => {
    routes['/api/plan?term=s5'] = () => reply(FINALIZED)
    const done = FINALIZED.final?.done ?? []
    routes['/api/plan/checklist?term=s5'] = (_, init) => {
      const body = JSON.parse(String(init?.body))
      return reply({ ...FINALIZED, version: 19, final: { ...FINALIZED.final, done: body.done } })
    }
    renderPane()
    const box = await screen.findByRole('checkbox', { name: /INF361-01P/ })
    expect(box).not.toBeChecked()
    await userEvent.click(box)

    expect(screen.getByRole('checkbox', { name: /INF361-01P/ })).toBeChecked()
    await waitFor(() => expect(calls('/api/plan/checklist')).toHaveLength(1))
    const call = calls('/api/plan/checklist')[0]
    expect(call?.[1]?.method).toBe('PUT')
    expect(bodyOf(call)).toEqual({ done: [...done, 'INF361-01P'] })
    // Not disabled meanwhile: focus stays on the box that was ticked.
    expect(screen.getByRole('checkbox', { name: /INF361-01P/ })).toBeEnabled()
  })
})

describe('plan calls', () => {
  it.each([
    ['alternatives', 'Показать другие варианты', 'alternatives', undefined],
    ['refresh', 'Обновить места', 'refresh', undefined],
  ])('%s is a POST for the term with no version', async (_, label, route, body) => {
    routes[`/api/plan/${route}?term=s5`] = () => reply(at(MIDWAY, 2))
    renderPane()
    await userEvent.click(await screen.findByRole('button', { name: label }))
    await waitFor(() => expect(calls(`/api/plan/${route}`)).toHaveLength(1))
    expect(calls(`/api/plan/${route}`)[0]?.[1]?.method).toBe('POST')
    expect(calls(`/api/plan/${route}`)[0]?.[1]?.body).toBe(body)
  })
})
