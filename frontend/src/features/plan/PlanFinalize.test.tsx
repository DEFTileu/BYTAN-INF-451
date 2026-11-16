import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { fixture } from './fixtures'
import { renderPane } from './renderPane'

const FINAL = (() => {
  const final = fixture('finalized').view?.final
  if (!final) throw new Error('the finalized fixture has no checklist')
  return final
})()

afterEach(() => vi.unstubAllGlobals())

const finalize = () =>
  screen.getByRole('button', { name: /Готово: собрать чеклист|Собрать чеклист заново/ })

describe('Готово', () => {
  it('with no issues, finalizes at once without a confirmation', async () => {
    const { actions } = renderPane('midway', {}, { issues: [] })
    expect(screen.getByText('Проблем нет')).toBeInTheDocument()
    await userEvent.click(finalize())
    expect(actions.onFinalize).toHaveBeenCalledWith(false)
  })

  it('is disabled with the reason while a blocking issue exists', async () => {
    const { actions } = renderPane(
      'midway',
      {},
      {
        issues: [{ code: 'not_eligible', severity: 'blocking', ref: 'INF372', message: '' }],
      },
    )
    expect(finalize()).toBeDisabled()
    expect(finalize()).toHaveAccessibleDescription('Исправьте: курс недоступен: INF372')
    expect(screen.getByText('Исправьте: курс недоступен: INF372')).toBeInTheDocument()
    await userEvent.click(finalize())
    expect(actions.onFinalize).not.toHaveBeenCalled()
  })

  it('with only warnings, shows them and asks before building the checklist', async () => {
    const { actions } = renderPane('over-limit')
    const warnings = screen.getByText('Предупреждения').parentElement as HTMLElement
    expect(within(warnings).getByText('кредитов больше ориентира')).toBeInTheDocument()

    await userEvent.click(finalize())
    expect(actions.onFinalize).not.toHaveBeenCalled()
    const ask = screen.getByRole('group', { name: 'Вы видели предупреждения?' })
    expect(within(ask).getByRole('button', { name: 'Да, собрать чеклист' })).toHaveFocus()

    await userEvent.click(within(ask).getByRole('button', { name: 'Да, собрать чеклист' }))
    expect(actions.onFinalize).toHaveBeenCalledTimes(1)
    expect(actions.onFinalize).toHaveBeenCalledWith(true)
  })

  it('lets the student step back from the confirmation', async () => {
    const { actions } = renderPane('over-limit')
    await userEvent.click(finalize())
    await userEvent.click(screen.getByRole('button', { name: 'Вернуться к плану' }))
    expect(
      screen.queryByRole('group', { name: 'Вы видели предупреждения?' }),
    ).not.toBeInTheDocument()
    expect(finalize()).toBeEnabled()
    expect(actions.onFinalize).not.toHaveBeenCalled()
  })

  it('on a preview term, is disabled because there are no sections', () => {
    renderPane('preview')
    expect(finalize()).toBeDisabled()
    expect(
      screen.getByText('Секции ещё не опубликованы, чеклист собрать нельзя'),
    ).toBeInTheDocument()
  })

  it('on a preview term, names preview_term as the blocker, with the reason under the button', () => {
    renderPane('preview-blocked')
    const blocked = screen.getByText('Пока нельзя завершить').parentElement as HTMLElement
    expect(within(blocked).getByText('секции семестра ещё не опубликованы')).toBeInTheDocument()
    expect(within(blocked).queryByText(/s6/)).not.toBeInTheDocument()
    expect(finalize()).toBeDisabled()
    expect(finalize()).toHaveAccessibleDescription(
      'Секции ещё не опубликованы, чеклист собрать нельзя',
    )
  })

  it('names preview_term even before the server has listed it', () => {
    renderPane('preview')
    const blocked = screen.getByText('Пока нельзя завершить').parentElement as HTMLElement
    expect(within(blocked).getByText('секции семестра ещё не опубликованы')).toBeInTheDocument()
    expect(within(blocked).getByText('курс недоступен: INF372')).toBeInTheDocument()
  })

  it('says the same in English', () => {
    renderPane('preview-blocked', { language: 'en' })
    expect(screen.getByText('sections of this semester are not published yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Done: build the checklist' })).toBeDisabled()
  })

  it('once finalized and unchanged, is disabled and says the checklist is built', () => {
    renderPane('finalized')
    expect(finalize()).toBeDisabled()
    expect(screen.getByText('Чеклист собран, план с тех пор не менялся')).toBeInTheDocument()
  })

  it('after the plan changes, offers to rebuild without asking about being outdated', async () => {
    const { actions } = renderPane(
      'finalized',
      {},
      {
        final: { ...FINAL, outdated: true },
        issues: [{ code: 'final_outdated', severity: 'warning', ref: null, message: '' }],
      },
    )
    expect(screen.getByRole('button', { name: 'Собрать чеклист заново' })).toBeEnabled()
    expect(
      screen.getByText('План менялся после «Готово»: чеклист может быть устаревшим'),
    ).toBeInTheDocument()
    await userEvent.click(finalize())
    expect(actions.onFinalize).toHaveBeenCalledWith(false)
  })
})

describe('checklist', () => {
  const boxes = () => screen.getAllByRole('checkbox').map((b) => b.getAttribute('aria-label'))

  it('is not shown before «Готово»', () => {
    renderPane('midway')
    expect(screen.queryByRole('heading', { name: 'Чеклист регистрации' })).not.toBeInTheDocument()
  })

  it('orders rows by risk: fewest seats first, registered last', () => {
    renderPane('finalized')
    expect(boxes().map((l) => l?.split(' ')[0])).toEqual([
      'INF361-01P',
      'MAT271-01P',
      'INF351-02P',
      'INF361-01N',
      'INF351-01N',
      'MAT271-01N',
      'INF353-01N',
    ])
  })

  it('orders rows by risk even when the server sent them shuffled', () => {
    renderPane('finalized', {}, { final: { ...FINAL, rows: [...FINAL.rows].reverse() } })
    expect(boxes()[0]).toContain('INF361-01P')
    expect(boxes().at(-1)).toContain('INF353-01N')
  })

  it('puts a vanished section first and says so, even when the server sent it elsewhere', () => {
    const rows = fixture('vanished').view?.final?.rows ?? []
    renderPane('vanished', {}, { final: { ...FINAL, rows: [...rows].reverse() } })
    expect(boxes()[0]).toContain('MAT271-01P')
    expect(boxes().at(-1)).toContain('INF353-01N')
    const row = screen.getByRole('checkbox', { name: /MAT271-01P/ }).closest('li') as HTMLElement
    expect(within(row).getByText('секция пропала')).toBeInTheDocument()
    expect(within(row).getByText(/её больше нет в данных SDU/)).toBeInTheDocument()
    expect(
      within(row).getByText('Запасная вместо MAT271-01P: MAT271-02P · 8 мест'),
    ).toBeInTheDocument()
    expect(within(row).queryByText('места неизвестны')).not.toBeInTheDocument()
  })

  it('does not mark an ordinary row as vanished', () => {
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

  it('marks a registered row «уже записан»: checked, locked, no backups', () => {
    renderPane('finalized')
    const registered = screen.getByRole('checkbox', { name: /INF353-01N/ })
    expect(registered).toBeChecked()
    expect(registered).toBeDisabled()
    const row = registered.closest('li') as HTMLElement
    expect(within(row).getByText('уже записан')).toBeInTheDocument()
    expect(within(row).queryByText(/Запасная/)).not.toBeInTheDocument()
  })

  it('shows each row with its backup sections and what else a swap changes', () => {
    renderPane('finalized')
    const practice = screen
      .getByRole('checkbox', { name: /INF361-01P/ })
      .closest('li') as HTMLElement
    expect(
      within(practice).getByText('Запасная вместо INF361-01P: INF361-02P · 11 мест'),
    ).toBeInTheDocument()
    expect(
      within(practice).getByText('вт 13:30–15:20 · ауд. C-107 · A. Nurlan'),
    ).toBeInTheDocument()
    const lecture = screen
      .getByRole('checkbox', { name: /INF361-01N/ })
      .closest('li') as HTMLElement
    expect(
      within(lecture).getByText(/INF361-02N \+ INF361-03P · 6 мест · меняется также: INF361-01P/),
    ).toBeInTheDocument()
    const none = screen.getByRole('checkbox', { name: /INF351-01N/ }).closest('li') as HTMLElement
    expect(within(none).getByText('запасных секций нет')).toBeInTheDocument()
  })

  it('flags a nearly full section in words, with an icon, not colour alone', () => {
    renderPane('finalized')
    const row = screen.getByRole('checkbox', { name: /INF361-01P/ }).closest('li') as HTMLElement
    expect(within(row).getByText('2 места')).toBeInTheDocument()
    expect(row.querySelector('svg.ic-alert')).not.toBeNull()
  })

  it('sends ticks through the callback in both directions', async () => {
    const { actions } = renderPane('finalized')
    await userEvent.click(screen.getByRole('checkbox', { name: /INF361-01P/ }))
    expect(actions.onToggleChecklistRow).toHaveBeenLastCalledWith('INF361-01P', true)
    expect(screen.getByRole('checkbox', { name: /MAT271-01P/ })).toBeChecked()
    await userEvent.click(screen.getByRole('checkbox', { name: /MAT271-01P/ }))
    expect(actions.onToggleChecklistRow).toHaveBeenLastCalledWith('MAT271-01P', false)
  })

  it('counts registered rows as done', () => {
    renderPane('finalized')
    expect(screen.getByText('2 из 7')).toBeInTheDocument()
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

  it('refreshes seats from the checklist', async () => {
    const { actions } = renderPane('finalized')
    const checklist = screen.getByRole('region', { name: 'Чеклист регистрации' })
    await userEvent.click(within(checklist).getByRole('button', { name: /Обновить места/ }))
    expect(actions.onRefreshSeats).toHaveBeenCalled()
    expect(within(checklist).getByText('места проверены 3 мин назад')).toBeInTheDocument()
  })
})
