import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { fixture } from './fixtures'
import { PlanPane } from './PlanPane'
import { renderPane } from './renderPane'

const FINAL = (() => {
  const final = fixture('finalized').view?.final
  if (!final) throw new Error('the finalized fixture has no checklist')
  return final
})()

afterEach(() => vi.unstubAllGlobals())

const finalize = () =>
  screen.getByRole('button', {
    name: /Готово: собрать чеклист|Собрать чеклист заново|Открыть чеклист/,
  })
const footer = () => screen.getByRole('contentinfo')

describe('Готово', () => {
  it('with no issues, finalizes at once without a confirmation', async () => {
    const { actions } = renderPane('midway', {}, { issues: [] })
    expect(within(footer()).getByText('Проблем нет')).toBeInTheDocument()
    await userEvent.click(finalize())
    expect(actions.onFinalize).toHaveBeenCalledWith(false)
  })

  it('is disabled with the count and the reason while a blocking issue exists', async () => {
    const { actions } = renderPane(
      'midway',
      {},
      {
        issues: [{ code: 'not_eligible', severity: 'blocking', ref: 'INF372', message: '' }],
      },
    )
    expect(finalize()).toBeDisabled()
    expect(within(footer()).getByText('1 блокирующая проблема')).toBeInTheDocument()
    expect(finalize()).toHaveAccessibleDescription(
      expect.stringContaining('Исправьте: курс недоступен: INF372'),
    )
    await userEvent.click(finalize())
    expect(actions.onFinalize).not.toHaveBeenCalled()
  })

  it('counts the warnings in the footer and asks about them in a sheet before building', async () => {
    const { actions } = renderPane('over-limit')
    expect(within(footer()).getByText('1 предупреждение')).toBeInTheDocument()

    await userEvent.click(finalize())
    expect(actions.onFinalize).not.toHaveBeenCalled()
    const ask = screen.getByRole('dialog', { name: 'Вы видели предупреждения?' })
    expect(within(ask).getByText('предупреждение')).toBeInTheDocument()
    expect(within(ask).getByText('кредитов больше ориентира')).toBeInTheDocument()
    expect(within(ask).getByRole('button', { name: 'Да, собрать чеклист' })).toHaveFocus()

    await userEvent.click(within(ask).getByRole('button', { name: 'Да, собрать чеклист' }))
    expect(actions.onFinalize).toHaveBeenCalledTimes(1)
    expect(actions.onFinalize).toHaveBeenCalledWith(true)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('adds the stopped search to the sheet as information, not as a warning', async () => {
    renderPane('over-limit', {}, { search_complete: false })
    await userEvent.click(finalize())
    const ask = within(screen.getByRole('dialog'))
    expect(ask.getByText('к сведению')).toBeInTheDocument()
    expect(ask.getByText(/Поиск остановлен по лимиту/)).toBeInTheDocument()
  })

  it('lets the student step back from the sheet, by the button or Escape', async () => {
    const { actions } = renderPane('over-limit')
    await userEvent.click(finalize())
    await userEvent.click(screen.getByRole('button', { name: 'Вернуться к плану' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(finalize()).toBeEnabled()

    await userEvent.click(finalize())
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(actions.onFinalize).not.toHaveBeenCalled()
    expect(finalize()).toHaveFocus()
  })

  it('keeps Tab inside the warnings sheet and returns focus to the button on close', async () => {
    renderPane('over-limit')
    await userEvent.click(finalize())
    const ask = screen.getByRole('dialog', { name: 'Вы видели предупреждения?' })
    await userEvent.tab()
    expect(ask).toContainElement(document.activeElement as HTMLElement)
    await userEvent.tab()
    expect(ask).toContainElement(document.activeElement as HTMLElement)
    await userEvent.tab({ shift: true })
    await userEvent.tab({ shift: true })
    expect(ask).toContainElement(document.activeElement as HTMLElement)
    await userEvent.click(within(ask).getByRole('button', { name: 'Вернуться к плану' }))
    expect(finalize()).toHaveFocus()
  })

  it('on a preview term, is disabled because there are no sections', () => {
    renderPane('preview')
    expect(finalize()).toBeDisabled()
    expect(
      within(footer()).getByText('Секции ещё не опубликованы, чеклист собрать нельзя'),
    ).toBeInTheDocument()
  })

  it('on a preview term, still names the other blockers under the reason', () => {
    renderPane('preview')
    expect(within(footer()).getByText(/Исправьте: курс недоступен: INF372/)).toBeInTheDocument()
    expect(finalize()).toHaveAccessibleDescription(
      expect.stringContaining('Секции ещё не опубликованы'),
    )
  })

  it('does not print the term id the server attaches to preview_term', () => {
    renderPane('preview-blocked')
    expect(footer()).not.toHaveTextContent(/s6/)
    expect(finalize()).toBeDisabled()
  })

  it('says the same in English', () => {
    renderPane('preview-blocked', { language: 'en' })
    expect(
      within(footer()).getByText(
        'Sections are not published yet, so there is no checklist to build',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Done: build the checklist' })).toBeDisabled()
  })

  it('once finalized, opens on the checklist; back to the plan offers to open it again', async () => {
    const { actions } = renderPane('finalized')
    expect(screen.getByRole('region', { name: 'Чеклист регистрации' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Назад к плану' }))
    expect(screen.queryByRole('region', { name: 'Чеклист регистрации' })).not.toBeInTheDocument()
    expect(
      within(footer()).getByText('Чеклист собран, план с тех пор не менялся'),
    ).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Открыть чеклист' }))
    expect(screen.getByRole('region', { name: 'Чеклист регистрации' })).toBeInTheDocument()
    expect(actions.onFinalize).not.toHaveBeenCalled()
  })

  it('with warnings the student confirmed, back to the plan still offers to open the checklist, not to rebuild it', async () => {
    const warning = {
      code: 'over_credit_limit',
      severity: 'warning',
      ref: null,
      message: '',
    } as const
    const { actions } = renderPane('finalized', {}, { issues: [warning] })
    await userEvent.click(screen.getByRole('button', { name: 'Назад к плану' }))
    expect(within(footer()).getByText('1 предупреждение')).toBeInTheDocument()
    expect(finalize()).toHaveTextContent('Открыть чеклист')
    await userEvent.click(finalize())
    expect(screen.getByRole('region', { name: 'Чеклист регистрации' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(actions.onFinalize).not.toHaveBeenCalled()
  })

  it('after the plan changes, says so on the checklist and rebuilds from the plan without asking about it', async () => {
    const { actions } = renderPane(
      'finalized',
      {},
      {
        final: { ...FINAL, outdated: true },
        issues: [{ code: 'final_outdated', severity: 'warning', ref: null, message: '' }],
      },
    )
    expect(
      screen.getByText('План менялся после «Готово»: чеклист может быть устаревшим'),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Назад к плану' }))
    expect(finalize()).toHaveTextContent('Собрать чеклист заново')
    expect(finalize()).toBeEnabled()
    await userEvent.click(finalize())
    expect(actions.onFinalize).toHaveBeenCalledWith(false)
    expect(screen.getByRole('region', { name: 'Чеклист регистрации' })).toBeInTheDocument()
  })

  it('shows a proposed swap above the checklist, so it is not missed', () => {
    const repair = fixture('repair').view?.repair ?? null
    renderPane('finalized', {}, { repair })
    expect(screen.getByRole('region', { name: 'Чеклист регистрации' })).toBeInTheDocument()
    expect(screen.getAllByText('Предложена замена секций')).toHaveLength(1)
  })
})

describe('a jump from the chat', () => {
  const checklist = () => screen.queryByRole('region', { name: 'Чеклист регистрации' })

  it('leaves the checklist for the plan when its target is in the plan', () => {
    const { rerender, props } = renderPane('finalized')
    expect(checklist()).toBeInTheDocument()
    rerender(<PlanPane {...props} jump={{ kind: 'timetable' }} />)
    expect(checklist()).not.toBeInTheDocument()
    expect(document.getElementById('plan-timetable')).not.toBeNull()
  })

  it('opens the checklist from the plan when its target is the checklist', async () => {
    const { rerender, props } = renderPane('finalized')
    await userEvent.click(screen.getByRole('button', { name: 'Назад к плану' }))
    expect(document.getElementById('plan-checklist')).toBeNull()
    rerender(<PlanPane {...props} jump={{ kind: 'checklist' }} />)
    expect(checklist()).toBeInTheDocument()
    expect(document.getElementById('plan-checklist')).not.toBeNull()
  })
})

describe('checklist', () => {
  const region = () => within(screen.getByRole('region', { name: 'Чеклист регистрации' }))
  const courses = () =>
    region()
      .getAllByText(/^[A-Z]{3}\d{3}$/, { selector: 'code' })
      .map((c) => c.textContent)
  const group = (code: string) =>
    region().getByText(code, { selector: 'code' }).closest('li') as HTMLElement

  it('is not shown before «Готово»', () => {
    renderPane('midway')
    expect(screen.queryByRole('heading', { name: 'Чеклист регистрации' })).not.toBeInTheDocument()
  })

  it('puts the courses with few seats under "register these first", registered last', () => {
    renderPane('finalized')
    expect(courses()).toEqual(['INF361', 'MAT271', 'INF351', 'INF353'])
    expect(region().getByRole('heading', { name: 'Зарегистрируйте сначала' })).toBeInTheDocument()
    expect(region().getByRole('heading', { name: 'Потом' })).toBeInTheDocument()
  })

  it('orders by risk even when the server sent the rows shuffled', () => {
    renderPane('finalized', {}, { final: { ...FINAL, rows: [...FINAL.rows].reverse() } })
    expect(courses()).toEqual(['INF361', 'MAT271', 'INF351', 'INF353'])
  })

  it('shows each course once, with its sections as short codes', () => {
    renderPane('finalized')
    const inf361 = within(group('INF361'))
    expect(inf361.getByText('01P')).toBeInTheDocument()
    expect(inf361.getByText('01N')).toBeInTheDocument()
    expect(inf361.getByText('Machine Learning')).toBeInTheDocument()
  })

  it('puts a vanished section first and says so, even when the server sent it elsewhere', () => {
    const rows = fixture('vanished').view?.final?.rows ?? []
    renderPane('vanished', {}, { final: { ...FINAL, rows: [...rows].reverse() } })
    expect(courses()[0]).toBe('MAT271')
    expect(courses().at(-1)).toBe('INF353')
    const mat = within(group('MAT271'))
    expect(mat.getAllByText('секция пропала').length).toBeGreaterThan(0)
    expect(mat.getByText(/её больше нет в данных SDU/)).toBeInTheDocument()
    expect(mat.getByText('Запасная вместо MAT271-01P: MAT271-02P · 8 мест')).toBeInTheDocument()
    expect(mat.queryByText('места неизвестны')).not.toBeInTheDocument()
  })

  it('does not mark an ordinary course as vanished', () => {
    renderPane('finalized')
    expect(screen.queryByText('секция пропала')).not.toBeInTheDocument()
  })

  it('does not copy the code of a vanished section', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    renderPane('vanished')
    await userEvent.click(screen.getByRole('button', { name: 'Скопировать все коды' }))
    expect(writeText).toHaveBeenCalledWith(expect.not.stringContaining('MAT271-01P'))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('INF361-01P'))
  })

  it('marks a registered course «уже записан»: its section checked, locked, no backups', () => {
    renderPane('finalized')
    const inf353 = within(group('INF353'))
    const box = inf353.getByRole('checkbox', { name: /INF353-01N/ })
    expect(box).toBeChecked()
    expect(box).toBeDisabled()
    expect(inf353.getByText('уже записан')).toBeInTheDocument()
    expect(inf353.queryByText(/Запасная/)).not.toBeInTheDocument()
    expect(inf353.queryByText('запасных секций нет')).not.toBeInTheDocument()
  })

  it('lists the backups of a course and what else a swap changes', () => {
    renderPane('finalized')
    const inf361 = within(group('INF361'))
    expect(inf361.getByText('Запасная вместо INF361-01P: INF361-02P · 11 мест')).toBeInTheDocument()
    expect(
      inf361.getByText(/INF361-02N \+ INF361-03P · 6 мест · меняется также: INF361-01P/),
    ).toBeInTheDocument()
  })

  it('says when a course has no backup section at all', () => {
    const rows = FINAL.rows.map((r) => (r.course_code === 'INF351' ? { ...r, backups: [] } : r))
    renderPane('finalized', {}, { final: { ...FINAL, rows } })
    expect(within(group('INF351')).getByText('запасных секций нет')).toBeInTheDocument()
  })

  it('flags nearly full seats in words, with an icon, not colour alone', () => {
    renderPane('finalized')
    const tag = within(group('INF361')).getByText('2 места')
    expect(tag.querySelector('svg.ic-alert')).not.toBeNull()
    expect(within(group('INF351')).getByText('11 мест').querySelector('svg')).toBeNull()
  })

  it('keeps when and where a section meets in its tooltip', () => {
    renderPane('finalized')
    const chip = within(group('INF361')).getByText('01P').closest('label') as HTMLElement
    expect(chip).toHaveAttribute('title', expect.stringContaining('вт 13:30–15:20 · ауд. C-107'))
  })

  it('sends ticks through the callback in both directions', async () => {
    const { actions } = renderPane('finalized')
    await userEvent.click(screen.getByRole('checkbox', { name: /INF361-01P/ }))
    expect(actions.onToggleChecklistRow).toHaveBeenLastCalledWith('INF361-01P', true)
    expect(screen.getByRole('checkbox', { name: /MAT271-01P/ })).toBeChecked()
    await userEvent.click(screen.getByRole('checkbox', { name: /MAT271-01P/ }))
    expect(actions.onToggleChecklistRow).toHaveBeenLastCalledWith('MAT271-01P', false)
  })

  it('counts registered sections as done', () => {
    renderPane('finalized')
    expect(screen.getByText(/^2 из 7 · /)).toBeInTheDocument()
  })

  it('copies every code except the registered one', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    renderPane('finalized')
    await userEvent.click(screen.getByRole('button', { name: 'Скопировать все коды' }))
    expect(writeText).toHaveBeenCalledWith(
      ['INF361-01P', 'MAT271-01P', 'INF351-02P', 'INF361-01N', 'INF351-01N', 'MAT271-01N'].join(
        '\n',
      ),
    )
    expect(await screen.findByText('Коды скопированы')).toBeInTheDocument()
  })

  it('says so when copying fails', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    })
    renderPane('finalized')
    await userEvent.click(screen.getByRole('button', { name: 'Скопировать все коды' }))
    expect(
      await screen.findByText('Не удалось скопировать, выделите коды вручную'),
    ).toBeInTheDocument()
  })

  it('refreshes seats from the footer and says how old the last check is', async () => {
    const { actions } = renderPane('finalized')
    expect(screen.getByText(/места проверены 3 мин назад/)).toBeInTheDocument()
    await userEvent.click(within(footer()).getByRole('button', { name: /Обновить места/ }))
    expect(actions.onRefreshSeats).toHaveBeenCalled()
  })
})
