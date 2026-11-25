import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { DayWindowPref, PlanPreferences, PlanView } from '@/api/types'

import { EMPTY_WINDOW, windowError, windowsWith } from './dayWindows'
import { fixture } from './fixtures'
import { PlanPane } from './PlanPane'
import { renderPane } from './renderPane'

const MON: DayWindowPref = {
  day: 'mon',
  earliest_start: null,
  latest_end: '14:00',
  hard: true,
  bias: 'early',
}
const WED: DayWindowPref = {
  day: 'wed',
  earliest_start: '10:00',
  latest_end: null,
  hard: false,
  bias: null,
}
const prefs = (windows: DayWindowPref[]): Partial<PlanView> => ({
  preferences: {
    ...(fixture('midway').view as PlanView).preferences,
    day_windows: windows,
  } satisfies PlanPreferences,
})
const asInput = (w: DayWindowPref) => ({ ...w })

describe('day window chips', () => {
  it('shows each window with its times, its lean and its strictness in words', () => {
    renderPane('midway', {}, prefs([MON, WED]))
    expect(screen.getByText('Пн до 14:00 · пораньше')).toBeInTheDocument()
    expect(screen.getByText('Ср с 10:00')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Пн до 14:00 · пораньше: сделать желательным' }),
    ).toHaveTextContent('жёстко')
    expect(screen.getByRole('button', { name: 'Ср с 10:00: сделать жёстким' })).toHaveTextContent(
      'желательно',
    )
  })

  it('words them in English', () => {
    renderPane('midway', { language: 'en' }, prefs([MON]))
    expect(screen.getByText('Mon ≤ 14:00 · earlier')).toBeInTheDocument()
  })

  it('has no strictness to toggle on a window that only leans early or late', () => {
    renderPane('midway', {}, prefs([{ ...MON, latest_end: null }]))
    expect(screen.getByText('Пн · пораньше')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Пн · пораньше: сделать/ })).toBeNull()
  })

  it('flips one window between hard and soft, sending the whole list', async () => {
    const { actions } = renderPane('midway', {}, prefs([MON, WED]))
    await userEvent.click(screen.getByRole('button', { name: 'Ср с 10:00: сделать жёстким' }))
    expect(actions.onOp).toHaveBeenCalledWith({
      op: 'set_preferences',
      day_windows: [asInput(MON), { ...WED, hard: true }],
    })
  })

  it('removes one window by sending the list without it', async () => {
    const { actions } = renderPane('midway', {}, prefs([MON, WED]))
    await userEvent.click(
      screen.getByRole('button', { name: 'Убрать пожелание: Пн до 14:00 · пораньше' }),
    )
    expect(actions.onOp).toHaveBeenCalledWith({
      op: 'set_preferences',
      day_windows: [asInput(WED)],
    })
  })

  it('clears the key when the last window goes', async () => {
    const { actions } = renderPane('midway', {}, prefs([MON]))
    await userEvent.click(
      screen.getByRole('button', { name: 'Убрать пожелание: Пн до 14:00 · пораньше' }),
    )
    expect(actions.onOp).toHaveBeenCalledWith({ op: 'set_preferences', clear: ['day_windows'] })
  })
})

describe('the day window form', () => {
  async function openForm(windows: DayWindowPref[] = []) {
    const utils = renderPane('midway', {}, prefs(windows))
    await userEvent.click(screen.getByRole('button', { name: 'Добавить пожелание' }))
    await userEvent.selectOptions(screen.getByLabelText('Что задать'), 'day_window')
    return utils
  }
  const submit = () => userEvent.click(screen.getByRole('button', { name: 'Добавить' }))

  it('sends the new window with the stored ones, strict by default', async () => {
    const { actions } = await openForm([WED])
    await userEvent.selectOptions(screen.getByLabelText('День'), 'mon')
    await userEvent.type(screen.getByLabelText('Не позже'), '14:00')
    await userEvent.selectOptions(screen.getByLabelText('Какие пары'), 'early')
    await submit()
    expect(actions.onOp).toHaveBeenCalledWith({
      op: 'set_preferences',
      day_windows: [
        asInput(WED),
        { day: 'mon', earliest_start: null, latest_end: '14:00', hard: true, bias: 'early' },
      ],
    })
  })

  it('has nothing to be strict about in a window that only leans early or late', async () => {
    const { actions } = await openForm()
    const strict = { name: 'Жёстко (иначе — желательно)' }
    await userEvent.type(screen.getByLabelText('Не позже'), '14')
    expect(screen.getByRole('checkbox', strict)).toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('Не позже'))
    await userEvent.selectOptions(screen.getByLabelText('Какие пары'), 'early')
    expect(screen.queryByRole('checkbox', strict)).toBeNull()
    await submit()
    expect(actions.onOp).toHaveBeenCalledWith({
      op: 'set_preferences',
      day_windows: [
        { day: 'mon', earliest_start: null, latest_end: null, hard: false, bias: 'early' },
      ],
    })
  })

  it('takes a preference instead of a rule when the box is unticked', async () => {
    const { actions } = await openForm()
    await userEvent.type(screen.getByLabelText('Не раньше'), '10.30')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Жёстко (иначе — желательно)' }))
    await submit()
    expect(actions.onOp).toHaveBeenCalledWith({
      op: 'set_preferences',
      day_windows: [
        { day: 'mon', earliest_start: '10.30', latest_end: null, hard: false, bias: null },
      ],
    })
  })

  it('loads the default day and selected day, preserving the saved fields the student leaves alone', async () => {
    const saved = { ...WED, latest_end: '17:00', bias: 'late' } satisfies DayWindowPref
    const { actions } = await openForm([MON, saved])
    expect(screen.getByLabelText('Не позже')).toHaveValue('14:00')
    await userEvent.selectOptions(screen.getByLabelText('День'), 'wed')
    expect(screen.getByLabelText('Не раньше')).toHaveValue('10:00')
    expect(screen.getByLabelText('Не позже')).toHaveValue('17:00')
    expect(screen.getByLabelText('Какие пары')).toHaveValue('late')
    expect(screen.getByRole('checkbox', { name: 'Жёстко (иначе — желательно)' })).not.toBeChecked()
    await userEvent.clear(screen.getByLabelText('Не позже'))
    await userEvent.type(screen.getByLabelText('Не позже'), '16')
    await submit()
    expect(actions.onOp).toHaveBeenCalledWith({
      op: 'set_preferences',
      day_windows: [
        asInput(MON),
        { day: 'wed', earliest_start: '10:00', latest_end: '16', hard: false, bias: 'late' },
      ],
    })
  })

  it('preserves a newer change to any field the student leaves alone', async () => {
    const { actions, props, rerender } = await openForm([MON])
    await userEvent.clear(screen.getByLabelText('Не позже'))
    await userEvent.type(screen.getByLabelText('Не позже'), '16')
    const current = { ...MON, hard: false }
    rerender(<PlanPane {...props} view={{ ...(props.view as PlanView), ...prefs([current]) }} />)

    await submit()
    expect(actions.onOp).toHaveBeenCalledWith({
      op: 'set_preferences',
      day_windows: [{ ...current, latest_end: '16' }],
    })
  })

  it('does not send a start that is after the end, and says so next to the field', async () => {
    const { actions } = await openForm()
    await userEvent.type(screen.getByLabelText('Не раньше'), '15:00')
    await userEvent.type(screen.getByLabelText('Не позже'), '9:30')
    await submit()
    expect(screen.getByRole('alert')).toHaveTextContent('Начало не может быть позже конца')
    expect(screen.getByLabelText('Не позже')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Не позже')).toHaveAccessibleDescription(
      'Начало не может быть позже конца',
    )
    expect(actions.onOp).not.toHaveBeenCalled()

    await userEvent.clear(screen.getByLabelText('Не позже'))
    await userEvent.type(screen.getByLabelText('Не позже'), '18')
    await submit()
    expect(actions.onOp).toHaveBeenCalledTimes(1)
  })

  it('rejects a bound that is not a time, and a window that sets nothing', async () => {
    const { actions } = await openForm()
    await submit()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Укажите время или выберите «пораньше» или «попозже»',
    )
    await userEvent.type(screen.getByLabelText('Не позже'), '25:99')
    await submit()
    expect(screen.getByRole('alert')).toHaveTextContent('Введите время как 10:00')
    expect(actions.onOp).not.toHaveBeenCalled()
  })

  it('does not call a half-filled window empty while the student is still typing', async () => {
    await openForm()
    await userEvent.click(screen.getByLabelText('Не раньше'))
    await userEvent.tab()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('windowError', () => {
  it('lets a start equal to the end through, and a lean without times', () => {
    expect(windowError({ ...EMPTY_WINDOW, from: '10', to: '10:00' })).toBeNull()
    expect(windowError({ ...EMPTY_WINDOW, bias: 'late' })).toBeNull()
    expect(windowError({ ...EMPTY_WINDOW, from: '11', to: '10:59' })).toBe('order')
  })

  it('keeps the bounds a window does not name as they were stored', () => {
    const draft = { ...EMPTY_WINDOW, day: 'fri' as const, to: ' 13 ', hard: false }
    expect(windowsWith([MON], draft)).toEqual([
      asInput(MON),
      { day: 'fri', earliest_start: null, latest_end: '13', hard: false, bias: null },
    ])
  })
})
