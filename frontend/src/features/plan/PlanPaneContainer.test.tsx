import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { planKeys } from '@/api/plan'
import type { Me, PlanView } from '@/api/types'
import { AuthContext } from '@/features/auth/authContext'
import { ME } from '@/features/chat/fixtures'

import {
  COURSE_FACTS,
  COURSE_SECTIONS,
  ELECTIVE_OPTIONS,
  PIN_PREVIEW,
  SEAT_CHANGES,
  TERMS,
  fixture,
} from './fixtures'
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

const queryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } })

function renderPane(account: Me = { ...ME, language: 'ru' }, qc = queryClient()) {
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
  it('alternatives is a POST for the term with no version', async () => {
    routes['/api/plan/alternatives?term=s5'] = () => reply(at(MIDWAY, 2))
    renderPane()
    await userEvent.click(await screen.findByRole('button', { name: 'Показать другие варианты' }))
    await waitFor(() => expect(calls('/api/plan/alternatives')).toHaveLength(1))
    expect(calls('/api/plan/alternatives')[0]?.[1]?.method).toBe('POST')
    expect(calls('/api/plan/alternatives')[0]?.[1]?.body).toBeUndefined()
  })

  it('refresh is a POST with no version, shows the view it answers and the seats that moved', async () => {
    routes['/api/plan/refresh?term=s5'] = () =>
      reply({ view: { ...at(MIDWAY, 2), credits: 9 }, changed: SEAT_CHANGES })
    renderPane()
    await userEvent.click(await screen.findByRole('button', { name: 'Обновить места' }))
    await waitFor(() => expect(calls('/api/plan/refresh')).toHaveLength(1))
    expect(calls('/api/plan/refresh')[0]?.[1]?.method).toBe('POST')
    expect(calls('/api/plan/refresh')[0]?.[1]?.body).toBeUndefined()
    expect(await screen.findByText('9 кр · ориентир 21')).toBeInTheDocument()
    expect(screen.getByText('INF361-01P: 2 → 0 мест')).toBeInTheDocument()
    expect(screen.getByText('INF351-03P: 6 → 4 места')).toBeInTheDocument()
  })

  it('shows no seat notice for a refresh that moved nothing, and drops one on the next call', async () => {
    routes['/api/plan/refresh?term=s5'] = () =>
      reply({ view: at(MIDWAY, 2), changed: SEAT_CHANGES.slice(0, 1) })
    renderPane()
    await userEvent.click(await screen.findByRole('button', { name: 'Обновить места' }))
    expect(await screen.findByText('Места изменились')).toBeInTheDocument()

    routes['/api/plan/refresh?term=s5'] = () => reply({ view: at(MIDWAY, 3), changed: [] })
    await userEvent.click(screen.getByRole('button', { name: 'Обновить места' }))
    await waitFor(() => expect(calls('/api/plan/refresh')).toHaveLength(2))
    await waitFor(() => expect(screen.queryByText('Места изменились')).not.toBeInTheDocument())
  })
})

describe('course lookups', () => {
  const ADD_DROP = fixture('add-drop').view as PlanView
  const PREVIEWED = {
    ...(fixture('preview').view as PlanView),
    term: TERMS.terms[0],
    version: 1,
  }

  it('Поправить loads the bundles of the course and sends the one picked as set_registered', async () => {
    routes['/api/plan?term=s5'] = () => reply(ADD_DROP)
    routes['/api/plan/sections/MAT271?term=s5'] = () => reply(COURSE_SECTIONS.MAT271)
    routes['/api/plan/ops?term=s5'] = () =>
      reply({ view: { ...ADD_DROP, version: 15 }, results: [], diff: {} })
    renderPane()
    await userEvent.click(await screen.findByRole('button', { name: 'Поправить секцию MAT271' }))
    const radios = await screen.findAllByRole('radio')
    expect(calls('/api/plan/sections')).toHaveLength(1)

    await userEvent.click(radios[1] as HTMLElement)
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    await waitFor(() => expect(calls('/api/plan/ops')).toHaveLength(1))
    expect(bodyOf(calls('/api/plan/ops')[0])).toEqual({
      ops: [{ op: 'set_registered', code: 'MAT271', section_ids: ['MAT271-01N', 'MAT271-02P'] }],
      expected_version: ADD_DROP.version,
    })
  })

  it('asks for a course once, retries a failure, and reloads after the plan changes', async () => {
    routes['/api/plan?term=s5'] = () => reply(ADD_DROP)
    routes['/api/plan/sections/MAT271?term=s5'] = () =>
      reply({ error: 'internal', message: 'x' }, 500)
    routes['/api/plan/ops?term=s5'] = () =>
      reply({ view: { ...ADD_DROP, version: 15 }, results: [], diff: {} })
    renderPane()
    await userEvent.click(await screen.findByRole('button', { name: 'Поправить секцию MAT271' }))
    expect(await screen.findByText('Не удалось загрузить секции')).toBeInTheDocument()
    expect(calls('/api/plan/sections')).toHaveLength(1)

    routes['/api/plan/sections/MAT271?term=s5'] = () => reply(COURSE_SECTIONS.MAT271)
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(await screen.findAllByRole('radio')).toHaveLength(2)
    expect(calls('/api/plan/sections')).toHaveLength(2)

    // The bundles say what fits the plan: any change of the plan asks again.
    await userEvent.click(
      screen.getAllByRole('button', { name: /^Убрать \S+ из плана$/ })[0] as HTMLElement,
    )
    await waitFor(() => expect(calls('/api/plan/sections')).toHaveLength(3))
  })

  it('a click on the grid loads the sections of that course and pins one', async () => {
    routes['/api/plan/sections/INF351?term=s5'] = () => reply(COURSE_SECTIONS.INF351)
    routes['/api/plan/ops?term=s5'] = () =>
      reply({ view: { ...at(MIDWAY, 2), pins: ['INF351-03P'] }, results: [], diff: {} })
    renderPane()
    await userEvent.click(
      await screen.findByRole('button', {
        name: 'INF351 practice, Wednesday 13:30–15:20, room B-204',
      }),
    )
    await userEvent.click(
      await screen.findByRole('button', { name: 'Закрепить секцию INF351-03P' }),
    )
    await waitFor(() => expect(calls('/api/plan/ops')).toHaveLength(1))
    expect(bodyOf(calls('/api/plan/ops')[0])).toEqual({
      ops: [{ op: 'pin', section_id: 'INF351-03P' }],
      expected_version: 1,
    })
    expect(calls('/api/plan/sections')[0]?.[0]).toBe('/api/plan/sections/INF351?term=s5')
  })

  it('a prerequisite link loads the facts of that course, by code and term', async () => {
    routes['/api/plan?term=s5'] = () => reply(PREVIEWED)
    routes['/api/plan/courses/INF355?term=s5'] = () => reply(COURSE_FACTS.INF355)
    renderPane()
    await userEvent.click(await screen.findByRole('button', { name: 'О курсе INF355' }))
    const panel = await screen.findByRole('region', { name: 'О курсе INF355' })
    expect(await within(panel).findByText('Computer Architecture')).toBeInTheDocument()
    expect(within(panel).getByText('INF251 Digital Logic')).toBeInTheDocument()
    expect(calls('/api/plan/courses')).toHaveLength(1)
  })

  it('keeps what it loaded per term: the other term asks again', async () => {
    routes['/api/plan?term=s5'] = () => reply(PREVIEWED)
    routes['/api/plan/courses/INF355?term=s5'] = () => reply(COURSE_FACTS.INF355)
    routes['/api/plan/courses/INF355?term=s6'] = () => reply(COURSE_FACTS.INF355)
    routes['/api/plan?term=s6'] = () => reply({ ...PREVIEWED, term: TERMS.terms[1] })
    renderPane()
    await userEvent.click(await screen.findByRole('button', { name: 'О курсе INF355' }))
    await screen.findByRole('region', { name: 'О курсе INF355' })

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Семестр' }), 's6')
    await userEvent.click(await screen.findByRole('button', { name: 'О курсе INF355' }))
    await waitFor(() => expect(calls('/api/plan/courses/INF355?term=s6')).toHaveLength(1))
    expect(calls('/api/plan/courses/INF355?term=s5')).toHaveLength(1)
  })

  describe('previewing a pin', () => {
    const PRACTICE = { name: 'INF351 practice, Wednesday 13:30–15:20, room B-204' }
    const previewOf = (id: string) => ({ name: `Посмотреть секцию ${id} на сетке` })
    const PIN = { name: 'Закрепить секцию INF351-03P' }
    const previewCalls = () => calls('/api/plan/preview')
    /** Like the real op, the server answers a dry run with the version the plan would have next. */
    const answer: Handler = (url, init) =>
      reply({
        ...PIN_PREVIEW,
        view: { ...PIN_PREVIEW.view, version: bodyOf([url, init]).expected_version + 1 },
      })
    const previewed = (call: [string, RequestInit?] | undefined) =>
      bodyOf(call).ops[0].section_id as string

    beforeEach(() => {
      routes['/api/plan/sections/INF351?term=s5'] = () => reply(COURSE_SECTIONS.INF351)
      routes['/api/plan/preview?term=s5'] = answer
    })

    async function openPanel(qc?: QueryClient) {
      renderPane(undefined, qc)
      await userEvent.click(await screen.findByRole('button', PRACTICE))
      return screen.findByRole('region', { name: /^Подходящие секции INF351/ })
    }

    it('asks the server for a dry run with the plan version, and saves nothing', async () => {
      const panel = within(await openPanel())
      await userEvent.click(await panel.findByRole('button', previewOf('INF351-03P')))
      expect(await panel.findByText('Если закрепить INF351-03P')).toBeInTheDocument()
      expect(previewCalls()).toHaveLength(1)
      expect(previewCalls()[0]?.[0]).toBe('/api/plan/preview?term=s5')
      expect(previewCalls()[0]?.[1]?.method).toBe('POST')
      expect(bodyOf(previewCalls()[0])).toEqual({
        ops: [{ op: 'pin', section_id: 'INF351-03P' }],
        expected_version: 1,
      })
      expect(calls('/api/plan/ops')).toHaveLength(0)
      expect(
        screen.getByRole('group', { name: /^INF351 practice, Thursday 15:30–17:20.*предпросмотр/ }),
      ).toBeInTheDocument()
    })

    it('answers from the cache when the same section is previewed again', async () => {
      const panel = within(await openPanel())
      const toggle = await panel.findByRole('button', previewOf('INF351-03P'))
      await userEvent.click(toggle)
      await panel.findByText('Если закрепить INF351-03P')
      await userEvent.click(toggle)
      expect(panel.queryByText('Если закрепить INF351-03P')).toBeNull()
      await userEvent.click(toggle)
      expect(await panel.findByText('Если закрепить INF351-03P')).toBeInTheDocument()
      expect(previewCalls()).toHaveLength(1)
    })

    it('shows only the answer for the section now previewed, and aborts the one it left', async () => {
      let finishFirst: (r: Response) => void = () => {}
      routes['/api/plan/preview?term=s5'] = (url, init) =>
        previewed([url, init]) === 'INF351-02P'
          ? new Promise<Response>((resolve) => (finishFirst = resolve))
          : answer(url, init)
      const panel = within(await openPanel())
      await userEvent.click(await panel.findByRole('button', previewOf('INF351-02P')))
      await waitFor(() => expect(previewCalls()).toHaveLength(1))
      expect(await panel.findByText('Считаю, как встанет секция…')).toBeInTheDocument()

      await userEvent.click(panel.getByRole('button', previewOf('INF351-03P')))
      expect(await panel.findByText('Если закрепить INF351-03P')).toBeInTheDocument()
      expect(previewCalls()[0]?.[1]?.signal?.aborted).toBe(true)

      finishFirst(reply({ ...PIN_PREVIEW, results: [] }))
      await new Promise((r) => setTimeout(r, 20))
      expect(panel.getByText('Если закрепить INF351-03P')).toBeInTheDocument()
      expect(panel.queryByText('Если закрепить INF351-02P')).toBeNull()
    })

    it('waits for a new locked preview after a version change and pins the previewed version', async () => {
      let finish: (response: Response) => void = () => {}
      routes['/api/plan/preview?term=s5'] = (url, init) =>
        bodyOf([url, init]).expected_version === 1
          ? answer(url, init)
          : new Promise<Response>((resolve) => (finish = resolve))
      routes['/api/plan/ops?term=s5'] = () => reply({ view: at(MIDWAY, 2), results: [], diff: {} })
      const panel = within(await openPanel())
      await userEvent.click(await panel.findByRole('button', previewOf('INF351-03P')))
      await panel.findByText('Если закрепить INF351-03P')

      await userEvent.click(
        screen.getAllByRole('button', { name: /^Убрать \S+ из плана$/ })[0] as HTMLElement,
      )
      await waitFor(() => expect(previewCalls()).toHaveLength(2))
      expect(bodyOf(previewCalls()[1]).expected_version).toBe(2)
      expect(await panel.findByText('Считаю, как встанет секция…')).toBeInTheDocument()
      const pin = panel.getByRole('button', PIN)
      expect(pin).toHaveAttribute('aria-disabled', 'true')
      await userEvent.click(pin)
      expect(calls('/api/plan/ops')).toHaveLength(1)

      finish(reply({ ...PIN_PREVIEW, view: at(PIN_PREVIEW.view, 3) }))
      await panel.findByText('Если закрепить INF351-03P')
      routes['/api/plan/ops?term=s5'] = () => reply({ ...PIN_PREVIEW, view: at(PIN_PREVIEW.view, 3) })
      await userEvent.click(pin)
      await waitFor(() => expect(calls('/api/plan/ops')).toHaveLength(2))
      expect(bodyOf(calls('/api/plan/ops')[1])).toEqual({
        ops: [{ op: 'pin', section_id: 'INF351-03P' }],
        expected_version: 2,
      })
    })

    it('uses the version shown at activation if the plan cache updates before Pin is sent', async () => {
      const qc = queryClient()
      const panel = within(await openPanel(qc))
      await userEvent.click(await panel.findByRole('button', previewOf('INF351-03P')))
      await panel.findByText('Если закрепить INF351-03P')
      const newer = at(MIDWAY, 2)
      routes['/api/plan/ops?term=s5'] = () => reply({ view: newer }, 409)
      const pin = panel.getByRole('button', PIN)
      pin.addEventListener('click', () => qc.setQueryData(planKeys.view('s5'), newer), {
        once: true,
      })
      await userEvent.click(pin)

      await waitFor(() => expect(calls('/api/plan/ops')).toHaveLength(1))
      expect(bodyOf(calls('/api/plan/ops')[0]).expected_version).toBe(1)
    })

    it.each([true, false])(
      'refreshes cached previews after a same-version seat refresh (open: %s)',
      async (open) => {
        routes['/api/plan/refresh?term=s5'] = () =>
          reply({ view: at(MIDWAY, 1), changed: SEAT_CHANGES })
        const panel = within(await openPanel())
        const toggle = await panel.findByRole('button', previewOf('INF351-03P'))
        await userEvent.click(toggle)
        await panel.findByText('Если закрепить INF351-03P')
        if (!open) await userEvent.click(toggle)

        let finish: (response: Response) => void = () => {}
        routes['/api/plan/preview?term=s5'] = () => new Promise((resolve) => (finish = resolve))
        await userEvent.click(screen.getByRole('button', { name: 'Обновить места' }))
        await waitFor(() => expect(toggle).toBeEnabled())
        if (!open) await userEvent.click(toggle)
        expect(await panel.findByText('Считаю, как встанет секция…')).toBeInTheDocument()
        expect(panel.queryByText('Если закрепить INF351-03P')).toBeNull()
        expect(panel.getByRole('button', PIN)).toHaveAttribute('aria-disabled', 'true')
        expect(previewCalls()).toHaveLength(2)

        finish(reply({ error: 'internal', message: 'x' }, 500))
        await panel.findByText('Не удалось посмотреть расписание')
        expect(panel.getByRole('button', PIN)).toHaveAttribute('aria-disabled', 'true')
        await userEvent.click(panel.getByRole('button', PIN))
        expect(calls('/api/plan/ops')).toHaveLength(0)
      },
    )

    it('restarts an in-flight preview after a same-version seat refresh', async () => {
      routes['/api/plan/refresh?term=s5'] = () =>
        reply({ view: at(MIDWAY, 1), changed: SEAT_CHANGES })
      routes['/api/plan/preview?term=s5'] = (url, init) =>
        previewCalls().length === 1 ? new Promise<Response>(() => {}) : answer(url, init)
      const panel = within(await openPanel())
      await userEvent.click(await panel.findByRole('button', previewOf('INF351-03P')))
      await panel.findByText('Считаю, как встанет секция…')
      await userEvent.click(screen.getByRole('button', { name: 'Обновить места' }))

      expect(await panel.findByText('Если закрепить INF351-03P')).toBeInTheDocument()
      expect(previewCalls()).toHaveLength(2)
      expect(previewCalls()[0]?.[1]?.signal?.aborted).toBe(true)
    })

    it('refreshes an open preview when a plan read returns changed data at the same version', async () => {
      const qc = queryClient()
      const panel = within(await openPanel(qc))
      await userEvent.click(await panel.findByRole('button', previewOf('INF351-03P')))
      await panel.findByText('Если закрепить INF351-03P')

      routes['/api/plan?term=s5'] = () =>
        reply({ ...at(MIDWAY, 1), seats_checked_at: '2026-11-25T10:00:00Z' })
      routes['/api/plan/preview?term=s5'] = () => new Promise<Response>(() => {})
      await act(async () => qc.invalidateQueries({ queryKey: planKeys.view('s5') }))

      expect(await panel.findByText('Считаю, как встанет секция…')).toBeInTheDocument()
      expect(previewCalls()).toHaveLength(2)
      expect(panel.getByRole('button', PIN)).toHaveAttribute('aria-disabled', 'true')
    })

    it('hides the previous answer during an open preview refetch and after it fails', async () => {
      const qc = queryClient()
      const panel = within(await openPanel(qc))
      await userEvent.click(await panel.findByRole('button', previewOf('INF351-03P')))
      await panel.findByText('Если закрепить INF351-03P')
      let finish: (response: Response) => void = () => {}
      routes['/api/plan/preview?term=s5'] = () => new Promise((resolve) => (finish = resolve))
      act(() => {
        void qc.invalidateQueries({ queryKey: planKeys.pinPreview('s5', 1, 'INF351-03P') })
      })

      expect(await panel.findByText('Считаю, как встанет секция…')).toBeInTheDocument()
      expect(panel.queryByText('Если закрепить INF351-03P')).toBeNull()
      expect(panel.getByRole('button', PIN)).toHaveAttribute('aria-disabled', 'true')

      finish(reply({ error: 'internal', message: 'x' }, 500))
      await panel.findByText('Не удалось посмотреть расписание')
      expect(panel.queryByText('Если закрепить INF351-03P')).toBeNull()
      expect(panel.getByRole('button', PIN)).toHaveAttribute('aria-disabled', 'true')
    })

    it('treats an answer about another plan version as a failure and reloads the plan', async () => {
      routes['/api/plan/preview?term=s5'] = () =>
        reply({ ...PIN_PREVIEW, view: { ...PIN_PREVIEW.view, version: 7 } })
      const panel = within(await openPanel())
      await userEvent.click(await panel.findByRole('button', previewOf('INF351-03P')))
      expect(await panel.findByText('Не удалось посмотреть расписание')).toBeInTheDocument()
      expect(panel.queryByText('Если закрепить INF351-03P')).toBeNull()
      await waitFor(() => expect(calls('/api/plan?term=s5').length).toBeGreaterThan(1))
    })

    it('shows a pin refusal without treating the unchanged version as stale', async () => {
      routes['/api/plan/preview?term=s5'] = () =>
        reply({
          ...PIN_PREVIEW,
          view: at(MIDWAY, 1),
          results: [
            {
              op: 'pin',
              ref: 'INF351-03P',
              status: 'rejected',
              reason: 'unknown_section',
              params: {},
              message: 'There is no section INF351-03P',
              confirm_id: null,
            },
          ],
        })
      const panel = within(await openPanel())
      await userEvent.click(await panel.findByRole('button', previewOf('INF351-03P')))
      expect(await panel.findByText(/нет такой секции/)).toBeInTheDocument()
      expect(panel.getByRole('button', PIN)).toHaveAttribute('aria-disabled', 'true')
      expect(calls('/api/plan?term=s5')).toHaveLength(1)
      expect(calls('/api/plan/ops')).toHaveLength(0)
    })

    it('says it could not preview and retries on request', async () => {
      routes['/api/plan/preview?term=s5'] = () => reply({ error: 'internal', message: 'x' }, 500)
      const panel = within(await openPanel())
      await userEvent.click(await panel.findByRole('button', previewOf('INF351-03P')))
      expect(await panel.findByText('Не удалось посмотреть расписание')).toBeInTheDocument()
      const pin = panel.getByRole('button', PIN)
      expect(pin).toHaveAttribute('aria-disabled', 'true')
      await userEvent.click(pin)
      expect(calls('/api/plan/ops')).toHaveLength(0)

      routes['/api/plan/preview?term=s5'] = answer
      await userEvent.click(panel.getByRole('button', { name: 'Повторить' }))
      expect(await panel.findByText('Если закрепить INF351-03P')).toBeInTheDocument()
      expect(pin).not.toHaveAttribute('aria-disabled')
      expect(previewCalls()).toHaveLength(2)
    })
  })
})
