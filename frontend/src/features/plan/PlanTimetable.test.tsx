import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { DayWindowPref } from '@/api/types'

import { COURSE_SECTIONS, fixture } from './fixtures'
import { renderPane } from './renderPane'

describe('preferences', () => {
  it('shows each preference as a chip with its strictness in words', () => {
    renderPane()
    expect(screen.getByText('пт свободна')).toBeInTheDocument()
    expect(screen.getByText('с 10:00')).toBeInTheDocument()
    expect(
      screen.getAllByRole('button', { name: /пт свободна: сделать желательным/ }),
    ).toHaveLength(1)
    expect(screen.getAllByText('жёстко')).toHaveLength(2)
  })

  it('makes a hard preference soft through onOp', async () => {
    const { actions } = renderPane()
    await userEvent.click(screen.getByRole('button', { name: 'пт свободна: сделать желательным' }))
    expect(actions.onOp).toHaveBeenCalledWith({
      op: 'set_preferences',
      free_days: [{ day: 'fri', hard: false }],
    })
  })

  it('removes the last free day by clearing the key', async () => {
    const { actions } = renderPane()
    await userEvent.click(screen.getByRole('button', { name: 'Убрать пожелание: пт свободна' }))
    expect(actions.onOp).toHaveBeenCalledWith({ op: 'set_preferences', clear: ['free_days'] })
  })

  it('adds a free day from the form', async () => {
    const { actions } = renderPane()
    await userEvent.click(screen.getByRole('button', { name: 'Добавить пожелание' }))
    await userEvent.selectOptions(screen.getByLabelText('День'), 'wed')
    await userEvent.click(screen.getByRole('button', { name: 'Добавить' }))
    expect(actions.onOp).toHaveBeenCalledWith({
      op: 'set_preferences',
      free_days: [
        { day: 'fri', hard: true },
        { day: 'wed', hard: true },
      ],
    })
  })

  it('rejects a time that is not a time, next to the field', async () => {
    const { actions } = renderPane()
    await userEvent.click(screen.getByRole('button', { name: 'Добавить пожелание' }))
    await userEvent.selectOptions(screen.getByLabelText('Что задать'), 'latest_end')
    const time = screen.getByLabelText('Время')
    await userEvent.type(time, '25:99')
    await userEvent.click(screen.getByRole('button', { name: 'Добавить' }))
    expect(time).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Введите время как 10:00')
    expect(time).toHaveAccessibleDescription('Введите время как 10:00')
    expect(actions.onOp).not.toHaveBeenCalled()

    await userEvent.clear(time)
    await userEvent.type(time, '18.30')
    await userEvent.click(screen.getByRole('button', { name: 'Добавить' }))
    expect(actions.onOp).toHaveBeenCalledWith({
      op: 'set_preferences',
      latest_end: { time: '18.30', hard: true },
    })
  })
})

describe('timetable', () => {
  it('draws the plan timetable with the existing grid, its sections to click', () => {
    renderPane()
    expect(
      screen.getByRole('button', { name: 'INF351 lecture, Monday 10:30–12:20, room C-201' }),
    ).toBeInTheDocument()
  })

  it('prints the grid and its legend in the pane language', () => {
    renderPane()
    expect(screen.getByText('Пн')).toBeInTheDocument()
    expect(screen.queryByText('Mon')).not.toBeInTheDocument()
    expect(screen.getAllByText('Лекция').length).toBeGreaterThan(0)
    expect(screen.queryByText('Lecture')).not.toBeInTheDocument()
    expect(screen.getByText('перерыв 10 мин')).toBeInTheDocument()
    expect(screen.queryByText('10-min break')).not.toBeInTheDocument()
  })

  it('on a preview term, says the timetable comes later instead of drawing an empty grid', () => {
    renderPane('preview')
    expect(screen.getByText(/Расписание появится, когда откроется регистрация/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /lecture/ })).not.toBeInTheDocument()
  })

  it('with no timetable yet, says so and what to do', () => {
    renderPane('midway', {}, { timetable: null })
    expect(screen.getByText('Расписание ещё не собрано')).toBeInTheDocument()
  })

  it('lists unplaced courses with their reasons and the filter that removed every section', () => {
    renderPane('unplaced')
    const list = within(screen.getByText('Не встали в расписание').parentElement as HTMLElement)
    expect(
      list.getByText(/ни одна секция не подходит под ваши условия · мешает: пт свободна/),
    ).toBeInTheDocument()
    expect(list.getByText(/пересекается с MAT271, INF351/)).toBeInTheDocument()
  })

  it('offers each concession as a button that goes through onOp', async () => {
    const { actions } = renderPane('unplaced')
    expect(screen.getByText('1 пара в пятницу')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Сделать пятницу пожеланием' }))
    expect(actions.onOp).toHaveBeenLastCalledWith({
      op: 'set_preferences',
      free_days: [{ day: 'fri', hard: false }],
    })
    await userEvent.click(screen.getByRole('button', { name: 'Сделать «с 10:00» пожеланием' }))
    expect(actions.onOp).toHaveBeenLastCalledWith({
      op: 'set_preferences',
      earliest_start: { time: '10:00', hard: false },
    })
    await userEvent.click(screen.getByRole('button', { name: 'Открепить секцию INF351-01N' }))
    expect(actions.onOp).toHaveBeenLastCalledWith({ op: 'unpin', section_id: 'INF351-01N' })
  })

  it('offers a hard day window as a concession and names it in the filter', async () => {
    const window: DayWindowPref = {
      day: 'mon',
      earliest_start: '10:00',
      latest_end: null,
      hard: true,
      bias: null,
    }
    const prefs = fixture('unplaced').view?.preferences
    if (!prefs) throw new Error('the unplaced fixture has a plan')
    const { actions } = renderPane(
      'unplaced',
      {},
      {
        preferences: { ...prefs, day_windows: [window] },
        unplaced: [
          { code: 'INF361', reason: 'filtered', filters: ['day_window:mon'], conflicts_with: [] },
        ],
        diagnostics: {
          no_choice: [],
          incompatible_pairs: [],
          relaxations: [{ kind: 'day_window', ref: 'mon', cost: 2, section_ids: ['INF361-04P'] }],
          drops: [],
          search_complete: true,
        },
      },
    )
    expect(screen.getByText(/мешает: время в пн/)).toBeInTheDocument()
    expect(screen.getByText('2 пары вне окна: понедельник')).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: 'Сделать время на понедельник пожеланием' }),
    )
    expect(actions.onOp).toHaveBeenLastCalledWith({
      op: 'set_preferences',
      day_windows: [{ ...window, hard: false }],
    })
  })

  it('offers dropping a course, or choosing another elective for its slot', async () => {
    const { actions } = renderPane('unplaced')
    await userEvent.click(screen.getByRole('button', { name: 'Убрать INF271' }))
    expect(actions.onOp).toHaveBeenLastCalledWith({ op: 'remove', code: 'INF271' })
    await userEvent.click(
      screen.getByRole('button', { name: 'Выбрать другой вариант для слота INF3XX' }),
    )
    expect(actions.onOp).toHaveBeenLastCalledWith({ op: 'clear_elective', slot: 'INF3XX' })
  })

  it('says a course was never built into the timetable', () => {
    renderPane(
      'midway',
      {},
      { unplaced: [{ code: 'INF351', reason: 'not_built', filters: [], conflicts_with: [] }] },
    )
    expect(screen.getByText(/в расписание он пока не попал/)).toBeInTheDocument()
  })

  it('says when the search stopped at its limit', () => {
    renderPane('unplaced', {}, { search_complete: false })
    expect(screen.getByText(/Поиск остановлен по лимиту/)).toBeInTheDocument()
  })
})

describe('repair proposal', () => {
  it('lists every section it changes, not only the full one', () => {
    renderPane('repair')
    const card = within(screen.getByRole('region', { name: 'Предложена замена секций' }))
    const changes = within(card.getByRole('list', { name: 'Что поменяется' }))
    expect(changes.getAllByRole('listitem')).toHaveLength(2)
    expect(changes.getByText('INF361-01P')).toBeInTheDocument()
    expect(changes.getByText('INF361-02P')).toBeInTheDocument()
    expect(changes.getByText('заполнена')).toBeInTheDocument()
    expect(changes.getByText('INF351-02P')).toBeInTheDocument()
    expect(changes.getByText('INF351-03P')).toBeInTheDocument()
  })

  it('Заменить, Оставить как есть and Показать другие each call back with the proposal', async () => {
    const { actions } = renderPane('repair')
    await userEvent.click(screen.getByRole('button', { name: 'Заменить' }))
    expect(actions.onApplyRepair).toHaveBeenCalledWith('rp-1')
    await userEvent.click(screen.getByRole('button', { name: 'Оставить как есть' }))
    expect(actions.onOp).toHaveBeenCalledWith({ op: 'dismiss_repair', proposal_id: 'rp-1' })
    await userEvent.click(screen.getByRole('button', { name: 'Показать другие' }))
    expect(actions.onShowAlternatives).toHaveBeenCalled()
  })

  it('names a section that has no replacement', () => {
    renderPane(
      'repair',
      {},
      {
        repair: {
          id: 'rp-2',
          base_section_ids: ['INF361-01P'],
          section_ids: [],
          replaced: {},
          reasons: { 'INF361-01P': 'gone' },
          unresolved: ['INF361-01P'],
          kinds: { 'INF361-01P': 'practice' },
        },
      },
    )
    expect(screen.getByText('Нет замены для: INF361-01P')).toBeInTheDocument()
    expect(screen.getByText(/убирается без замены/)).toBeInTheDocument()
  })

  it('is not shown when there is no proposal', () => {
    renderPane('midway')
    expect(
      screen.queryByRole('region', { name: 'Предложена замена секций' }),
    ).not.toBeInTheDocument()
  })
})

describe('alternatives', () => {
  it('compares each variant by its labels and what it changes, and selects one', async () => {
    const { actions } = renderPane('over-limit')
    expect(screen.getByText('Текущее расписание')).toBeInTheDocument()
    expect(screen.getByText('начинается позже всех')).toBeInTheDocument()
    expect(screen.getByText('больше свободных мест')).toBeInTheDocument()
    expect(screen.getByText('свободный понедельник')).toBeInTheDocument()
    expect(screen.getByText('добавляет INF361-02P, убирает INF361-01P')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Выбрать вариант A' }))
    expect(actions.onSelectAlternative).toHaveBeenCalledWith('A')
  })

  it('puts a thumbnail and the numbers on the current timetable and on each variant', () => {
    renderPane('over-limit')
    const items = within(
      screen.getByText('Другие варианты').parentElement?.parentElement as HTMLElement,
    )
      .getAllByRole('listitem')
      .filter((li) => li.className.includes('rounded-xl'))
    expect(items).toHaveLength(3)
    expect(
      within(items[0] as HTMLElement).getByText(/окон: 1 · 10:30–15:20 · дни: пн, вт, ср, чт/),
    ).toBeInTheDocument()
    expect(
      within(items[1] as HTMLElement).getByText(
        /окон: 2 · 10:30–17:20 · дни: пн, вт, ср, чт · мин\. мест: 5/,
      ),
    ).toBeInTheDocument()
    expect(
      within(items[2] as HTMLElement).getByText(
        /окон: 0 · 10:30–17:20 · дни: вт, ср, чт · мин\. мест: 8/,
      ),
    ).toBeInTheDocument()
  })

  it('shows a variant on the full week grid on request, and hides it again', async () => {
    const { actions } = renderPane('over-limit')
    const onGrid = { name: 'INF361 practice, Thursday 15:30–17:20, room C-110' }
    expect(screen.queryByRole('group', onGrid)).not.toBeInTheDocument()
    const show = screen.getByRole('button', { name: 'Показать вариант A на сетке' })
    expect(show).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(show)
    expect(screen.getByRole('group', onGrid)).toBeInTheDocument()
    expect(screen.getByText('Вариант A: так выглядит неделя')).toBeInTheDocument()
    expect(actions.onSelectAlternative).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Скрыть сетку' }))
    expect(screen.queryByRole('group', onGrid)).not.toBeInTheDocument()
  })

  it('draws one variant on the grid at a time', async () => {
    renderPane('over-limit')
    await userEvent.click(screen.getByRole('button', { name: 'Показать вариант A на сетке' }))
    await userEvent.click(screen.getByRole('button', { name: 'Показать вариант B на сетке' }))
    expect(screen.queryByText('Вариант A: так выглядит неделя')).not.toBeInTheDocument()
    expect(screen.getByText('Вариант B: так выглядит неделя')).toBeInTheDocument()
  })

  it('writes the comparison in English', () => {
    renderPane('over-limit', { language: 'en' })
    expect(
      screen.getByText(/gaps: 2 · 10:30–17:20 · days: Mon, Tue, Wed, Thu · fewest seats: 5/),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show variant B on the grid' })).toBeInTheDocument()
  })

  it('leaves out the numbers of a variant the server sent none for', () => {
    const base = fixture('over-limit').view?.alternatives ?? []
    renderPane('over-limit', {}, { alternatives: base.map((a) => ({ ...a, metrics: null })) })
    expect(screen.queryByText(/окон: 2/)).not.toBeInTheDocument()
    expect(screen.queryByText(/окон: 0/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Выбрать вариант A' })).toBeInTheDocument()
  })

  it('asks for alternatives on request', async () => {
    const { actions } = renderPane('midway')
    await userEvent.click(screen.getByRole('button', { name: 'Показать другие варианты' }))
    expect(actions.onShowAlternatives).toHaveBeenCalled()
  })
})

describe('pin from the grid', () => {
  const PRACTICE = { name: 'INF351 practice, Wednesday 13:30–15:20, room B-204' }
  const LECTURE = { name: 'INF351 lecture, Monday 10:30–12:20, room C-201' }
  const ready = { INF351: { status: 'ready' as const, data: COURSE_SECTIONS.INF351 } }
  const panel = () => within(screen.getByRole('region', { name: /^Подходящие секции INF351/ }))

  it('asks for the sections of the clicked course and waits for them', async () => {
    const { actions } = renderPane()
    await userEvent.click(screen.getByRole('button', PRACTICE))
    expect(actions.onRequestSections).toHaveBeenCalledWith('INF351')
    expect(screen.getByRole('button', PRACTICE)).toHaveAttribute('aria-pressed', 'true')
    expect(panel().getByText('Загружаю секции…')).toBeInTheDocument()
  })

  it('lists the sections of that kind that fit, and pins the one picked', async () => {
    const { actions } = renderPane('midway', { sections: ready })
    await userEvent.click(screen.getByRole('button', PRACTICE))
    const items = panel().getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent(
      'INF351-02P · практика · ср 13:30–15:20 · ауд. B-204 · R. Yerlan',
    )
    expect(items[0]).toHaveTextContent('в расписании')
    expect(items[1]).toHaveTextContent(
      'INF351-03P · практика · чт 15:30–17:20 · ауд. B-110 · R. Yerlan',
    )
    expect(items[1]).toHaveTextContent('4 места')

    await userEvent.click(panel().getByRole('button', { name: 'Закрепить секцию INF351-03P' }))
    expect(actions.onOp).toHaveBeenCalledWith({ op: 'pin', section_id: 'INF351-03P' })
  })

  it('offers only the kind clicked, and leaves out a section that would clash', async () => {
    renderPane('midway', { sections: ready })
    await userEvent.click(screen.getByRole('button', LECTURE))
    const items = panel().getAllByRole('listitem')
    expect(items).toHaveLength(1)
    expect(items[0]).toHaveTextContent('INF351-01N · лекция')
  })

  it('shows a pinned section as pinned, with a way to unpin it', async () => {
    const { actions } = renderPane('midway', {
      sections: {
        INF351: { status: 'ready', data: { ...COURSE_SECTIONS.INF351, pins: ['INF351-03P'] } },
      },
    })
    await userEvent.click(screen.getByRole('button', PRACTICE))
    expect(panel().getByText('закреплена')).toBeInTheDocument()
    expect(panel().queryByRole('button', { name: 'Закрепить секцию INF351-03P' })).toBeNull()
    await userEvent.click(panel().getByRole('button', { name: 'Открепить секцию INF351-03P' }))
    expect(actions.onOp).toHaveBeenCalledWith({ op: 'unpin', section_id: 'INF351-03P' })
  })

  it('says when no other section fits', async () => {
    const data = {
      ...COURSE_SECTIONS.INF351,
      bundles: COURSE_SECTIONS.INF351.bundles.map((b) => ({ ...b, current: false, fits: false })),
    }
    renderPane('midway', { sections: { INF351: { status: 'ready', data } } })
    await userEvent.click(screen.getByRole('button', PRACTICE))
    expect(panel().getByText('Других подходящих секций нет')).toBeInTheDocument()
  })

  it('shows a failed load with a retry', async () => {
    const { actions } = renderPane('midway', { sections: { INF351: { status: 'error' } } })
    await userEvent.click(screen.getByRole('button', PRACTICE))
    expect(panel().getByRole('alert')).toHaveTextContent('Не удалось загрузить секции')
    await userEvent.click(panel().getByRole('button', { name: 'Повторить' }))
    expect(actions.onRequestSections).toHaveBeenCalledWith('INF351')
  })

  it('closes from the same section again, and from Закрыть', async () => {
    renderPane('midway', { sections: ready })
    await userEvent.click(screen.getByRole('button', PRACTICE))
    await userEvent.click(screen.getByRole('button', PRACTICE))
    expect(screen.queryByRole('region', { name: /^Подходящие секции/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', LECTURE))
    await userEvent.click(panel().getByRole('button', { name: 'Закрыть' }))
    expect(screen.queryByRole('region', { name: /^Подходящие секции/ })).not.toBeInTheDocument()
  })

  it('works on the phone grid too, in English', async () => {
    renderPane('midway', { compact: true, language: 'en', sections: ready })
    await userEvent.click(screen.getByRole('button', PRACTICE))
    expect(
      within(
        screen.getByRole('region', { name: 'Sections of INF351 that fit · practice' }),
      ).getByRole('button', { name: 'Pin section INF351-03P' }),
    ).toBeInTheDocument()
  })

  it('leaves a registered course alone: its sections change through Поправить', () => {
    renderPane('add-drop')
    expect(screen.getByRole('group', LECTURE)).toBeInTheDocument()
    expect(screen.queryByRole('button', LECTURE)).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'INF353 lecture, Wednesday 10:30–11:20, room C-104' }),
    ).toBeInTheDocument()
  })

  it('does not make the thumbnails of the variants clickable', async () => {
    renderPane('over-limit')
    await userEvent.click(screen.getByRole('button', { name: 'Показать вариант A на сетке' }))
    expect(
      screen.getByRole('group', { name: 'INF361 practice, Thursday 15:30–17:20, room C-110' }),
    ).toBeInTheDocument()
  })
})
