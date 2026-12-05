import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { COURSE_FACTS, COURSE_SECTIONS, ELECTIVE_OPTIONS, SEAT_CHANGES, fixture } from './fixtures'
import { PlanPane } from './PlanPane'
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
    expect(screen.getByText('Регистрация на семестр закрыта')).toBeInTheDocument()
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

  it('shows one credits meter that spans 41 and marks the guide', () => {
    renderPane()
    const meter = screen.getByRole('meter')
    expect(meter).toHaveAttribute('aria-valuemax', '41')
    expect(meter).toHaveAttribute('aria-valuetext', '12 / 41 · ориентир 21')
    expect(screen.getAllByRole('meter')).toHaveLength(1)
  })

  it('over the guide: the footer warns, and nothing is blocked', () => {
    renderPane('over-limit')
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuetext', '24 / 41 · ориентир 21')
    expect(screen.getByText(/кредитов больше ориентира/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Готово: собрать чеклист' })).toBeEnabled()
  })

  it('writes the credits in English too', () => {
    renderPane('over-limit', { language: 'en' })
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuetext', '24 / 41 · guide 21')
  })

  it('undoes with the label of the last step', async () => {
    const { actions } = renderPane('midway')
    expect(
      screen.getByText('INF271 Operating Systems', { selector: 'button span' }),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Отменить/ }))
    expect(actions.onUndo).toHaveBeenCalled()
  })

  it('names only the code and subject of the last step on the undo button', () => {
    renderPane('midway')
    expect(
      screen.getByRole('button', { name: 'Отменить · INF271 Operating Systems' }),
    ).toBeInTheDocument()
  })

  it('names a few subjects of a step, each once, and counts the rest', () => {
    const items = ['X1', 'X1', 'X2', 'X3', 'X4', 'X5'].map((code) => ({
      code: 'add' as const,
      params: { code },
    }))
    renderPane('midway', {}, { last_step: { actor: 'assistant', items, summary: '+5' } })
    expect(screen.getByRole('button', { name: 'Отменить · X1, X2, X3, и ещё 2' })).toBeEnabled()
  })

  it('takes the subject of a pin from its section', () => {
    const items = [{ code: 'pin' as const, params: { section: 'INF271-01N' } }]
    renderPane('midway', {}, { last_step: { actor: 'student', items, summary: 'pin' } })
    expect(
      screen.getByRole('button', { name: 'Отменить · INF271 Operating Systems' }),
    ).toBeInTheDocument()
  })

  it('says only "Undo" for a step about no subject', () => {
    const items = [{ code: 'set_preferences' as const, params: {} }]
    renderPane(
      'midway',
      { language: 'en' },
      { last_step: { actor: 'student', items, summary: 'fri free' } },
    )
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled()
  })

  it('can_undo decides: a last step with nothing to undo leaves the button off', () => {
    renderPane('midway', {}, { can_undo: false })
    expect(screen.getByRole('button', { name: 'Нечего отменять' })).toBeDisabled()
  })

  it('disables undo and says why when there is nothing to undo', () => {
    renderPane('preview')
    expect(screen.getByRole('button', { name: 'Нечего отменять' })).toBeDisabled()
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
    expect(screen.getByRole('button', { name: /^Отменить/ })).toHaveFocus()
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

  it('a prerequisite the plan holds nowhere still shows its title, and does not jump', () => {
    renderPane('preview')
    expect(screen.queryByRole('button', { name: 'INF355 Computer Architecture' })).toBeNull()
    expect(document.getElementById('plan-course-INF356')).toHaveTextContent(
      'при условии сдачи INF355 Computer Architecture',
    )
  })

  it('a locked course with no missing codes says why in words, from the reason code', () => {
    const locked = fixture('preview').view?.courses.find((c) => c.code === 'INF372')
    if (!locked) throw new Error('the preview fixture has no locked course')
    renderPane(
      'preview',
      {},
      {
        courses: [
          { ...locked, missing: [], reason_code: 'missing_coreq', params: { codes: 'INF372L' } },
        ],
      },
    )
    expect(document.getElementById('plan-course-INF372')).toHaveTextContent(
      'нужен вместе с ним INF372L, его нет в плане',
    )
  })

  it('a provisional course reads "при условии сдачи X" with the title the plan knows, and jumps to it', async () => {
    renderPane('provisional')
    expect(document.getElementById('plan-course-INF357')).toHaveTextContent(
      'при условии сдачи INF353 Information Security',
    )
    await userEvent.click(screen.getByRole('button', { name: 'INF353 Information Security' }))
    expect(document.activeElement).toBe(document.getElementById('plan-course-INF353'))
  })

  it('registered courses show their sections from the plan and a Поправить action', () => {
    renderPane('add-drop')
    const row = document.getElementById('plan-course-INF351')
    expect(row).toHaveTextContent('записан: INF351-01N · пн 10:30, INF351-02P · ср 13:30')
    expect(screen.getByRole('button', { name: 'Поправить секцию INF351' })).toBeInTheDocument()
  })

  it('a registered section the timetable does not draw is still named', () => {
    renderPane('add-drop', {}, { registered: { INF351: ['INF351-09N'], MAT271: [] } })
    expect(document.getElementById('plan-course-INF351')).toHaveTextContent('записан: INF351-09N')
  })

  it('Поправить asks for the sections of the course and waits for them', async () => {
    const { actions } = renderPane('add-drop')
    await userEvent.click(screen.getByRole('button', { name: 'Поправить секцию MAT271' }))
    expect(actions.onRequestSections).toHaveBeenCalledWith('MAT271')
    expect(screen.getByText('Загружаю секции…')).toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
  })

  it('Поправить offers the bundles with times, instructors and seats, and sends the one picked', async () => {
    const { actions } = renderPane('add-drop', {
      sections: { MAT271: { status: 'ready', data: COURSE_SECTIONS.MAT271 } },
    })
    await userEvent.click(screen.getByRole('button', { name: 'Поправить секцию MAT271' }))
    const form = within(screen.getByRole('form', { name: 'Секции курса MAT271' }))
    expect(form.getAllByRole('radio')).toHaveLength(2)
    expect(
      form.getAllByText('MAT271-01N · лекция · вт 10:30–12:20 · ауд. A-105 · Prof. T. Bolat'),
    ).toHaveLength(2)
    expect(
      form.getByText('MAT271-02P · практика · пт 13:30–15:20 · ауд. A-108 · B. Samal'),
    ).toBeInTheDocument()
    expect(form.getByText('18 мест')).toBeInTheDocument()
    expect(form.getByText('7 мест')).toBeInTheDocument()

    // Its section is not known: nothing is chosen, so nothing can be saved yet.
    expect(form.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
    await userEvent.click(form.getAllByRole('radio')[1] as HTMLElement)
    await userEvent.click(form.getByRole('button', { name: 'Сохранить' }))
    expect(actions.onOp).toHaveBeenCalledWith({
      op: 'set_registered',
      code: 'MAT271',
      section_ids: ['MAT271-01N', 'MAT271-02P'],
    })
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
  })

  it('Поправить starts on the bundle the student is registered for, and saves only a change', async () => {
    const { actions } = renderPane('add-drop', {
      sections: { INF351: { status: 'ready', data: COURSE_SECTIONS.INF351 } },
    })
    await userEvent.click(screen.getByRole('button', { name: 'Поправить секцию INF351' }))
    const [first, second] = screen.getAllByRole('radio')
    expect(first).toBeChecked()
    expect(screen.getByText('сейчас')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
    await userEvent.click(second as HTMLElement)
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(actions.onOp).toHaveBeenCalledWith({
      op: 'set_registered',
      code: 'INF351',
      section_ids: ['INF351-01N', 'INF351-03P'],
    })
  })

  it('Поправить marks a bundle that clashes, but lets it be chosen', async () => {
    renderPane('add-drop', {
      sections: { INF351: { status: 'ready', data: COURSE_SECTIONS.INF351 } },
    })
    await userEvent.click(screen.getByRole('button', { name: 'Поправить секцию INF351' }))
    expect(screen.getAllByText('пересекается с остальным расписанием')).toHaveLength(2)
    expect(screen.getAllByRole('radio')[2]).toBeEnabled()
  })

  it('Поправить warns when the data does not say which practices go with which lectures', async () => {
    renderPane('add-drop', {
      sections: {
        MAT271: { status: 'ready', data: { ...COURSE_SECTIONS.MAT271, links_known: false } },
      },
    })
    await userEvent.click(screen.getByRole('button', { name: 'Поправить секцию MAT271' }))
    expect(screen.getByText(/Связи лекций и практик в данных неизвестны/)).toBeInTheDocument()
  })

  it('Поправить says so when the course has no sections, and can be cancelled', async () => {
    renderPane('add-drop', {
      sections: { MAT271: { status: 'ready', data: { ...COURSE_SECTIONS.MAT271, bundles: [] } } },
    })
    await userEvent.click(screen.getByRole('button', { name: 'Поправить секцию MAT271' }))
    expect(screen.getByText('У курса нет опубликованных секций')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Отмена' }))
    expect(screen.queryByText('У курса нет опубликованных секций')).not.toBeInTheDocument()
  })

  it('Поправить shows a failed load with a retry, and can be cancelled', async () => {
    const { actions } = renderPane('add-drop', { sections: { MAT271: { status: 'error' } } })
    await userEvent.click(screen.getByRole('button', { name: 'Поправить секцию MAT271' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Не удалось загрузить секции')
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(actions.onRequestSections).toHaveBeenCalledTimes(1)
    expect(actions.onRequestSections).toHaveBeenCalledWith('MAT271')
  })

  it('a registered course with no known section says clashes are not checked', () => {
    renderPane('add-drop')
    expect(document.getElementById('plan-course-MAT271')).toHaveTextContent(
      'пересечения с этим курсом не проверяются',
    )
  })

  it('lists candidates in one list, each with its kind, and adds one', async () => {
    const { actions } = renderPane()
    const row = (code: string) => document.getElementById(`plan-course-${code}`)
    expect(row('INF271')).toHaveTextContent('Пересдачи ·')
    expect(row('INF481')).toHaveTextContent('Вперёд ·')
    await userEvent.click(screen.getByRole('button', { name: 'Добавить INF271 в план' }))
    expect(actions.onOp).toHaveBeenCalledWith({ op: 'add', code: 'INF271' })
    expect(screen.getAllByText('проверь в портале').length).toBeGreaterThan(0)
  })

  it('words each candidate by its reason code and values, not by the English text', () => {
    renderPane()
    const row = (code: string) => document.getElementById(`plan-course-${code}`)
    expect(row('INF271')).toHaveTextContent('не сдан ранее, можно пересдать')
    expect(row('HUM101')).toHaveTextContent('не пройден в 2-м семестре')
    expect(row('INF481')).toHaveTextContent('из 7-го семестра, в портале открыт уже сейчас')
  })

  it('a candidate that is a slot row is filled by choosing an option for its slot key', async () => {
    const { actions } = renderPane('midway', {
      electiveOptions: {
        'INF2XX@3': { status: 'ready', view: { ...ELECTIVE_OPTIONS, slot: 'INF2XX@3' } },
      },
    })
    expect(screen.queryByRole('button', { name: 'Добавить INF2XX в план' })).not.toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: 'Выбрать вариант для слота Free elective' }),
    )
    expect(actions.onRequestElectiveOptions).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Взять INF361 в слот INF2XX@3' }))
    expect(actions.onOp).toHaveBeenCalledWith({
      op: 'choose_elective',
      slot: 'INF2XX@3',
      code: 'INF361',
    })
  })

  it('asks for the options of a slot-row candidate the first time it opens', async () => {
    const { actions } = renderPane()
    await userEvent.click(
      screen.getByRole('button', { name: 'Выбрать вариант для слота Free elective' }),
    )
    expect(actions.onRequestElectiveOptions).toHaveBeenCalledWith('INF2XX@3')
  })

  it('keeps removed courses collapsed until opened, then restores one', async () => {
    const { actions } = renderPane('add-drop')
    const toggle = screen.getByRole('button', { name: /Убранные/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'Вернуть HUM201 в план' })).not.toBeInTheDocument()
    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const row = screen.getByRole('button', { name: 'Вернуть HUM201 в план' }).closest('li')
    expect(within(row as HTMLElement).getByText('Kazakh Language')).toBeInTheDocument()
    expect(within(row as HTMLElement).getByText('3 кр')).toBeInTheDocument()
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
    expect(
      first.getByText('интерес · ИИ и ML · открывает курс · INF462 · 9 мест · язык: English'),
    ).toBeInTheDocument()
    expect(first.getByText('встаёт как есть')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Почему в этом порядке' }))
    expect(first.getByText(/интерес · ИИ и ML \+2 · встаёт без правок/)).toBeInTheDocument()
    expect(first.getByText(/открывает курс · INF462 \+1/)).toBeInTheDocument()

    expect(screen.getByText('не встаёт')).toBeInTheDocument()
    expect(screen.getByText('Недоступны')).toBeInTheDocument()
    expect(screen.getByText('нужен MAT281, он ещё не сдан')).toBeInTheDocument()
    expect(screen.queryByText(/which you haven't passed/)).not.toBeInTheDocument()
    expect(screen.getByText('при условии сдачи INF355')).toBeInTheDocument()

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
            semester: 5,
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

describe('localisation by reason code', () => {
  const preview = fixture('preview').view
  const locked = preview?.courses.find((c) => c.code === 'INF372')

  it('words a locked course in English from its code and values', () => {
    renderPane('preview', { language: 'en' })
    expect(document.getElementById('plan-course-INF372')).toHaveTextContent(
      'locked · missing INF271 Operating Systems',
    )
    expect(document.getElementById('plan-course-INF356')).toHaveTextContent(
      'provided you pass INF355',
    )
  })

  it('falls back to the English text only for a code this build does not know', () => {
    if (!preview || !locked) throw new Error('fixture')
    const unknown = {
      ...locked,
      missing: [],
      reason_code: 'brand_new' as never,
      reason: 'Brand new rule applies',
    }
    renderPane('preview', {}, { courses: [unknown] })
    expect(document.getElementById('plan-course-INF372')).toHaveTextContent(
      'Brand new rule applies',
    )
  })

  it('tells a rejected operation in words, from its code and values', () => {
    renderPane('preview')
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Не получилось')
    expect(alert).toHaveTextContent('INF372: недоступен: нужны INF271')
    expect(alert).not.toHaveTextContent("haven't passed")
  })

  it('tells it in English too, and falls back to the message for an unknown code', () => {
    const { rerender, props } = renderPane('preview', { language: 'en' })
    expect(screen.getByRole('alert')).toHaveTextContent('INF372: not available: needs INF271')
    rerender(
      <PlanPane
        {...props}
        results={[
          {
            op: 'add',
            ref: 'INF999',
            status: 'rejected',
            reason: 'from_the_future' as never,
            params: {},
            message: 'Something the server now says',
            confirm_id: null,
          },
        ]}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('INF999: Something the server now says')
  })

  it('shows nothing for operations that applied', () => {
    renderPane('midway', {
      results: [
        {
          op: 'add',
          ref: 'INF271',
          status: 'applied',
          reason: null,
          params: {},
          message: 'Added INF271',
          confirm_id: null,
        },
      ],
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('tells prerequisites from corequisites in a refused add, in both languages', () => {
    const result = {
      op: 'add' as const,
      ref: 'INF372',
      status: 'rejected' as const,
      reason: 'not_eligible' as const,
      params: { missing: 'INF271,INF272', missing_co: 'INF372L' },
      message: 'Needs things',
      confirm_id: null,
    }
    const { rerender, props } = renderPane('midway', { results: [result] })
    expect(screen.getByRole('alert')).toHaveTextContent(
      'INF372: недоступен: нужны INF271, INF272; нужны вместе с ним INF372L',
    )
    rerender(<PlanPane {...props} language="en" />)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'INF372: not available: needs INF271, INF272; needs INF372L alongside it',
    )
    rerender(<PlanPane {...props} results={[{ ...result, params: {} }]} />)
    expect(screen.getByRole('alert')).toHaveTextContent('INF372: недоступен')
  })

  it('words a section the server does not know, with its list param', () => {
    renderPane('midway', {
      results: [
        {
          op: 'set_registered',
          ref: 'INF353',
          status: 'rejected',
          reason: 'unknown_section',
          params: { sections: 'INF353-09N,INF353-10P' },
          message: 'INF353 has no section INF353-09N, INF353-10P',
          confirm_id: null,
        },
      ],
    })
    expect(screen.getByRole('alert')).toHaveTextContent(
      'INF353: нет такой секции: INF353-09N, INF353-10P',
    )
  })
})

describe('prerequisite links', () => {
  const open = (code = 'INF271') =>
    userEvent.click(screen.getByRole('button', { name: `О курсе ${code}` }))

  it('opens the course facts under the locked course', async () => {
    const { actions } = renderPane('preview', {
      facts: { INF271: { status: 'ready', data: COURSE_FACTS.INF271 } },
    })
    const row = document.getElementById('plan-course-INF372') as HTMLElement
    expect(screen.queryByRole('region', { name: 'О курсе INF271' })).not.toBeInTheDocument()
    await userEvent.click(within(row).getByRole('button', { name: 'О курсе INF271' }))

    const panel = within(screen.getByRole('region', { name: 'О курсе INF271' }))
    expect(panel.getByText('Operating Systems')).toBeInTheDocument()
    expect(panel.getByText('6 кр')).toBeInTheDocument()
    expect(
      panel.getByText('6 ECTS · 4-й семестр · обязательный · Computer Science'),
    ).toBeInTheDocument()
    expect(panel.getByText('не сдан ранее, можно пересдать')).toBeInTheDocument()
    expect(panel.getByText('Открывает')).toBeInTheDocument()
    expect(
      panel.getByText('INF372 Operating Systems Security, INF356 Computer Networks'),
    ).toBeInTheDocument()
    expect(actions.onRequestFacts).not.toHaveBeenCalled()
  })

  it('opens the facts on top of the pane, above the course rows, and moves focus to them', async () => {
    renderPane('preview', {
      facts: { INF271: { status: 'ready', data: COURSE_FACTS.INF271 } },
    })
    await userEvent.click(screen.getByRole('button', { name: 'О курсе INF271' }))
    const panel = screen.getByRole('region', { name: 'О курсе INF271' })
    const row = document.getElementById('plan-course-INF372') as HTMLElement
    expect(panel.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(panel).toHaveFocus()
  })

  it('waits for the facts, and closes again from the same button or Закрыть', async () => {
    const { actions } = renderPane('preview')
    await open()
    expect(screen.getByText('Загружаю курс…')).toBeInTheDocument()
    expect(actions.onRequestFacts).toHaveBeenCalledTimes(1)
    expect(actions.onRequestFacts).toHaveBeenCalledWith('INF271')
    const button = screen.getByRole('button', { name: 'О курсе INF271' })
    expect(button).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(button)
    expect(screen.queryByText('Загружаю курс…')).not.toBeInTheDocument()
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Закрыть' }))
    expect(screen.queryByText('Загружаю курс…')).not.toBeInTheDocument()
  })

  it('shows a failed load with a retry', async () => {
    const { actions } = renderPane('preview', { facts: { INF271: { status: 'error' } } })
    await open()
    const panel = within(screen.getByRole('region', { name: 'О курсе INF271' }))
    expect(panel.getByRole('alert')).toHaveTextContent('Не удалось загрузить курс')
    await userEvent.click(panel.getByRole('button', { name: 'Повторить' }))
    expect(actions.onRequestFacts).toHaveBeenCalledWith('INF271')
  })

  it('says a course cannot be taken yet, with what it needs', async () => {
    renderPane('preview', {
      facts: { INF355: { status: 'ready', data: COURSE_FACTS.INF355 } },
    })
    await userEvent.click(screen.getByRole('button', { name: 'О курсе INF355' }))
    const panel = within(screen.getByRole('region', { name: 'О курсе INF355' }))
    expect(panel.getByText('нужен INF251, он ещё не сдан')).toBeInTheDocument()
    const needed = within(panel.getByText('INF251').closest('li') as HTMLElement)
    expect(needed.getByText('Digital Logic')).toBeInTheDocument()
    expect(needed.getByText('не сдан')).toBeInTheDocument()
  })

  it('has a link on a prerequisite the plan holds too, next to its jump', async () => {
    const { actions } = renderPane('provisional')
    await userEvent.click(screen.getByRole('button', { name: 'О курсе INF353' }))
    expect(actions.onRequestFacts).toHaveBeenCalledWith('INF353')
    expect(screen.getByRole('button', { name: 'INF353 Information Security' })).toBeInTheDocument()
  })

  it('writes the panel in English', async () => {
    renderPane('preview', {
      language: 'en',
      facts: { INF271: { status: 'ready', data: COURSE_FACTS.INF271 } },
    })
    await userEvent.click(screen.getByRole('button', { name: 'About INF271' }))
    expect(screen.getByText('Opens up')).toBeInTheDocument()
    expect(
      screen.getByText('6 ECTS · semester 4 · required · Computer Science'),
    ).toBeInTheDocument()
  })
})

describe('seat refresh notice', () => {
  it('says which sections moved, from how many seats to how many', () => {
    renderPane('midway', { seatChanges: SEAT_CHANGES })
    const notice = screen.getByText('Места изменились').parentElement as HTMLElement
    expect(notice).toHaveTextContent('INF361-01P: 2 → 0 мест · INF351-03P: 6 → 4 места')
  })

  it('writes it in English, and says how many more there are', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({
      section_id: `INF361-0${i}P`,
      seats_before: 3,
      seats_after: 1,
    }))
    renderPane('midway', { language: 'en', seatChanges: many })
    expect(screen.getByText(/^INF361-00P: 3 → 1 seat · /)).toBeInTheDocument()
    expect(screen.getByText(/ · and 3 more$/)).toBeInTheDocument()
  })

  it('shows nothing when no seat moved', () => {
    renderPane('midway', { seatChanges: [] })
    expect(screen.queryByText('Места изменились')).not.toBeInTheDocument()
  })
})
