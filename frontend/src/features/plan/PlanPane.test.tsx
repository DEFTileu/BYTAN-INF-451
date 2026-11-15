import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ELECTIVE_OPTIONS } from './fixtures'
import { renderPane } from './renderPane'

describe('header', () => {
  it('lists the terms and reports the one picked', async () => {
    const { actions } = renderPane()
    const select = screen.getByRole('combobox', { name: 'Семестр' })
    expect(select).toHaveValue('s5')
    expect(
      within(select).getByRole('option', { name: 'Осень 2027 · 5-й семестр' }),
    ).toBeInTheDocument()
    await userEvent.selectOptions(select, 's6')
    expect(actions.onSelectTerm).toHaveBeenCalledWith('s6')
  })

  it('says registration is open on a live term and has no Проверить', () => {
    renderPane()
    expect(screen.getByText('Регистрация открыта')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Проверить' })).not.toBeInTheDocument()
    expect(screen.queryByText('Демо-данные')).not.toBeInTheDocument()
  })

  it('offers Проверить on a preview term, which re-asks for that term', async () => {
    const { actions } = renderPane('preview')
    expect(screen.getByText('Секции ещё не опубликованы')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Проверить' }))
    expect(actions.onSelectTerm).toHaveBeenCalledWith('s6')
  })

  it('labels demo data separately from the mode', () => {
    renderPane('demo')
    expect(screen.getByText('Демо-данные')).toBeInTheDocument()
    expect(screen.getByText('Регистрация открыта')).toBeInTheDocument()
  })

  it('does not claim a freshness it never forced', async () => {
    const { actions } = renderPane()
    expect(screen.getByText(/места не обновлялись/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Обновить места' }))
    expect(actions.onRefreshSeats).toHaveBeenCalled()
  })

  it('says how long ago the seats were refreshed once they were', () => {
    renderPane('add-drop')
    expect(screen.getByText(/места обновлены 18 мин назад/)).toBeInTheDocument()
    expect(screen.queryByText(/места не обновлялись/)).not.toBeInTheDocument()
  })

  it('shows one credits meter and no warning within the guide', () => {
    renderPane()
    expect(screen.getByText('12 кр · ориентир 21')).toBeInTheDocument()
    expect(screen.queryByText(/больше ориентира/)).not.toBeInTheDocument()
    expect(screen.getAllByRole('meter')).toHaveLength(1)
  })

  it('over the guide: names it in words, and still blocks nothing', () => {
    renderPane('over-limit')
    expect(screen.getByText('24 кр · ориентир 21')).toBeInTheDocument()
    expect(screen.getByText('на 3 кр больше ориентира')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Готово: собрать чеклист' })).toBeEnabled()
  })

  it('writes the over-limit text in English too', () => {
    renderPane('over-limit', { language: 'en' })
    expect(screen.getByText('24 cr · guide 21')).toBeInTheDocument()
    expect(screen.getByText('3 cr over the guide')).toBeInTheDocument()
  })

  it('undoes with the label of the last step', async () => {
    const { actions } = renderPane('midway')
    expect(screen.getByText('ассистент: +INF271')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Отменить' }))
    expect(actions.onUndo).toHaveBeenCalled()
  })

  it('disables undo and says why when there is nothing to undo', () => {
    renderPane('preview')
    expect(screen.getByRole('button', { name: 'Отменить' })).toBeDisabled()
    expect(screen.getByText('Нечего отменять')).toBeInTheDocument()
  })
})

describe('pane states', () => {
  it('loading: a skeleton that announces itself, no plan content', () => {
    renderPane('loading')
    expect(screen.getByRole('status', { name: 'Загружаю план семестра' })).toHaveAttribute(
      'aria-busy',
      'true',
    )
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('error: says what failed and retries', async () => {
    const onRetry = vi.fn()
    renderPane('error', { onRetry })
    expect(screen.getByRole('alert')).toHaveTextContent('Не удалось загрузить план')
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('empty: says why and what to do, and keeps the term selector to leave', () => {
    renderPane('empty')
    expect(screen.getByText('В этом семестре нечего планировать')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Семестр' })).toBeInTheDocument()
  })

  it('busy: every control is disabled until the operation settles', () => {
    renderPane('midway', { busy: true })
    expect(screen.getByRole('button', { name: 'Убрать INF351 из плана' })).toBeDisabled()
    expect(screen.getByRole('combobox', { name: 'Семестр' })).toBeDisabled()
    expect(screen.getByText('Применяю изменение…')).toBeInTheDocument()
  })

  it('writes English when asked', () => {
    renderPane('midway', { language: 'en' })
    expect(screen.getByRole('heading', { name: 'Required' })).toBeInTheDocument()
    expect(screen.getByText('not chosen')).toBeInTheDocument()
  })
})

describe('accessibility basics', () => {
  it('every action is a real button, and the selector is labelled', () => {
    renderPane('over-limit')
    for (const b of screen.getAllByRole('button')) expect(b.tagName).toBe('BUTTON')
    expect(screen.getByLabelText('Семестр')).toBeInTheDocument()
  })

  it('tab reaches the selector first, then the actions in order', async () => {
    renderPane()
    await userEvent.tab()
    expect(screen.getByRole('combobox', { name: 'Семестр' })).toHaveFocus()
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'Обновить места' })).toHaveFocus()
  })

  it('headings do not skip a level inside the pane', () => {
    renderPane('unplaced')
    const levels = screen.getAllByRole('heading').map((h) => Number(h.tagName[1]))
    levels.reduce((prev, level) => {
      expect(level - prev).toBeLessThanOrEqual(1)
      return level
    }, 2)
  })
})

describe('course groups', () => {
  it('removes a required course through the callback', async () => {
    const { actions } = renderPane()
    await userEvent.click(screen.getByRole('button', { name: 'Убрать INF351 из плана' }))
    expect(actions.onOp).toHaveBeenCalledWith({ op: 'remove', code: 'INF351' })
  })

  it('a locked course names its missing prerequisite by code and title', () => {
    renderPane('preview')
    const row = document.getElementById('plan-course-INF372')
    expect(row).not.toBeNull()
    expect(row).toHaveTextContent('заблокирован')
    expect(row).toHaveTextContent('не хватает INF271 Operating Systems')
  })

  it('the missing prerequisite links to its own row', async () => {
    renderPane('preview')
    await userEvent.click(screen.getByRole('button', { name: 'INF271 Operating Systems' }))
    expect(document.activeElement).toBe(document.getElementById('plan-course-INF271'))
  })

  it('a provisional course reads "при условии сдачи X"', () => {
    renderPane('preview')
    expect(document.getElementById('plan-course-INF356')).toHaveTextContent(
      'при условии сдачи INF355 Database Systems',
    )
  })

  it('registered courses show their section and a Поправить action', async () => {
    const { actions } = renderPane('add-drop')
    const row = document.getElementById('plan-course-INF351')
    expect(row).toHaveTextContent('записан: INF351-01N · пн 10:30, INF351-02P · ср 13:30')
    await userEvent.click(screen.getByRole('button', { name: 'Поправить секцию INF351' }))
    expect(actions.onEditRegistered).toHaveBeenCalledWith('INF351')
  })

  it('a registered course with no known section says clashes are not checked', () => {
    renderPane('add-drop')
    expect(document.getElementById('plan-course-MAT271')).toHaveTextContent(
      'пересечения с этим курсом не проверяются',
    )
  })

  it('lists candidates by kind and adds one', async () => {
    const { actions } = renderPane()
    expect(screen.getByRole('heading', { name: 'Пересдачи' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Вперёд' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Добавить INF271 в план' }))
    expect(actions.onOp).toHaveBeenCalledWith({ op: 'add', code: 'INF271' })
    expect(screen.getAllByText('проверь в портале').length).toBeGreaterThan(0)
  })

  it('keeps removed courses collapsed until opened, then restores one', async () => {
    const { actions } = renderPane('add-drop')
    const toggle = screen.getByRole('button', { name: /Убранные/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'Вернуть HUM201 в план' })).not.toBeInTheDocument()
    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('обязательный курс убран')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Вернуть HUM201 в план' }))
    expect(actions.onOp).toHaveBeenCalledWith({ op: 'restore', code: 'HUM201' })
  })

  it('shows a pinned section and unpins it', async () => {
    const { actions } = renderPane('over-limit')
    expect(screen.getByText('INF361-01P закреплена')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Открепить секцию INF361-01P' }))
    expect(actions.onOp).toHaveBeenCalledWith({ op: 'unpin', section_id: 'INF361-01P' })
  })
})

describe('elective slots', () => {
  it('an unchosen slot reads "не выбран" with Выбрать and Пропустить', async () => {
    const { actions } = renderPane()
    expect(screen.getByText('не выбран')).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: 'Пропустить слот Technical elective' }),
    )
    expect(actions.onOp).toHaveBeenCalledWith({ op: 'skip_slot', slot: 'INF3XX' })
  })

  it('Выбрать expands the options and asks for them', async () => {
    const { actions } = renderPane()
    const choose = screen.getByRole('button', {
      name: 'Выбрать вариант для слота Technical elective',
    })
    expect(choose).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(choose)
    expect(actions.onRequestElectiveOptions).toHaveBeenCalledWith('INF3XX')
    expect(screen.getByText('Загружаю варианты…')).toBeInTheDocument()
  })

  it('shows signal chips, fit, seats and language, then the unavailable ones with reasons', async () => {
    const { actions } = renderPane('midway', {
      electiveOptions: { INF3XX: { status: 'ready', view: ELECTIVE_OPTIONS } },
    })
    await userEvent.click(
      screen.getByRole('button', { name: 'Выбрать вариант для слота Technical elective' }),
    )
    const ranked = within(screen.getByRole('list', { name: 'Варианты' }))
    const first = within(ranked.getAllByRole('listitem')[0] as HTMLElement)
    expect(first.getByText('интерес · ML +2')).toBeInTheDocument()
    expect(first.getByText(/встаёт в расписание/)).toBeInTheDocument()
    expect(first.getByText('9 мест')).toBeInTheDocument()
    expect(first.getByText('язык: English')).toBeInTheDocument()

    expect(screen.getByText('не встаёт в расписание')).toBeInTheDocument()
    expect(screen.getByText('Недоступны')).toBeInTheDocument()
    expect(screen.getByText("Needs MAT281, which you haven't passed yet")).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Взять INF361 в слот INF3XX' }))
    expect(actions.onOp).toHaveBeenCalledWith({
      op: 'choose_elective',
      slot: 'INF3XX',
      code: 'INF361',
    })
  })

  it('an options error offers a retry', async () => {
    const { actions } = renderPane('midway', { electiveOptions: { INF3XX: { status: 'error' } } })
    await userEvent.click(
      screen.getByRole('button', { name: 'Выбрать вариант для слота Technical elective' }),
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Не удалось загрузить варианты слота')
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(actions.onRequestElectiveOptions).toHaveBeenCalledWith('INF3XX')
  })

  it('a chosen slot shows the course with Сменить and Очистить выбор', async () => {
    const { actions } = renderPane('over-limit')
    expect(document.getElementById('plan-course-INF361')).toHaveTextContent('Machine Learning')
    await userEvent.click(
      screen.getByRole('button', { name: 'Очистить выбор в слоте Technical elective' }),
    )
    expect(actions.onOp).toHaveBeenCalledWith({ op: 'clear_elective', slot: 'INF3XX' })
  })

  it('a skipped slot can be brought back', async () => {
    const { actions } = renderPane(
      'midway',
      {},
      {
        slots: [
          {
            code: 'INF3XX',
            group: 'Technical elective',
            credits: 6,
            choice: null,
            choice_from: null,
            skipped: true,
          },
        ],
      },
    )
    expect(screen.getByText('пропущен')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Вернуть слот' }))
    expect(actions.onOp).toHaveBeenCalledWith({ op: 'unskip_slot', slot: 'INF3XX' })
  })
})
