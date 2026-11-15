import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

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
  it('draws the plan timetable with the existing grid', () => {
    renderPane()
    expect(
      screen.getByRole('group', { name: 'INF351 lecture, Monday 10:30–12:20, room C-201' }),
    ).toBeInTheDocument()
  })

  it('on a preview term, says the timetable comes later instead of drawing an empty grid', () => {
    renderPane('preview')
    expect(screen.getByText(/Расписание появится, когда откроется регистрация/)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /lecture/ })).not.toBeInTheDocument()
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

  it('offers dropping a course, or choosing another elective for its slot', async () => {
    const { actions } = renderPane('unplaced')
    await userEvent.click(screen.getByRole('button', { name: 'Убрать INF271' }))
    expect(actions.onOp).toHaveBeenLastCalledWith({ op: 'remove', code: 'INF271' })
    await userEvent.click(
      screen.getByRole('button', { name: 'Выбрать другой вариант для слота INF3XX' }),
    )
    expect(actions.onOp).toHaveBeenLastCalledWith({ op: 'clear_elective', slot: 'INF3XX' })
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
    expect(actions.onDismissRepair).toHaveBeenCalledWith('rp-1')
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

  it('asks for alternatives on request', async () => {
    const { actions } = renderPane('midway')
    await userEvent.click(screen.getByRole('button', { name: 'Показать другие варианты' }))
    expect(actions.onShowAlternatives).toHaveBeenCalled()
  })
})
