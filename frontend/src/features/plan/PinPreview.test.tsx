import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { OpResult, PlanOpsResult, PlanView } from '@/api/types'

import { COURSE_SECTIONS, PIN_PREVIEW, fixture } from './fixtures'
import { PlanPane } from './PlanPane'
import { renderPane } from './renderPane'
import type { PinPreview } from './types'

const PRACTICE = { name: 'INF351 practice, Wednesday 13:30–15:20, room B-204' }
const ready = { INF351: { status: 'ready' as const, data: COURSE_SECTIONS.INF351 } }
const panel = () => within(screen.getByRole('region', { name: /^Подходящие секции INF351/ }))
const PIN = { name: 'Закрепить секцию INF351-03P' }
const MIDWAY = fixture('midway').view as PlanView

const preview = (state: PinPreview['state'], sectionId = 'INF351-03P'): PinPreview => ({
  sectionId,
  state,
})
const result = (over: Partial<PlanOpsResult>): PlanOpsResult => ({ ...PIN_PREVIEW, ...over })
const op = (over: Partial<OpResult>): OpResult => ({
  ...(PIN_PREVIEW.results[0] as OpResult),
  ...over,
})

/** Picks the practice on the grid, then lets the preview arrive: with it drawn, that block is no longer a button. */
async function open(props: Parameters<typeof renderPane>[1] = {}, view: Partial<PlanView> = {}) {
  const { preview: arrived, ...rest } = props
  const utils = renderPane('midway', { sections: ready, ...rest }, view)
  await userEvent.click(screen.getByRole('button', PRACTICE))
  utils.rerender(<PlanPane {...utils.props} preview={arrived} />)
  return utils
}

describe('asking for a preview', () => {
  it('previews on the explicit toggle at once, and drops it when toggled off', async () => {
    const { actions } = await open()
    const toggle = panel().getByRole('button', { name: 'Посмотреть секцию INF351-03P на сетке' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(toggle)
    expect(actions.onPreviewPin).toHaveBeenLastCalledWith('INF351-03P')
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(toggle)
    expect(actions.onPreviewPin).toHaveBeenLastCalledWith(null)
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
  })

  it('previews after a short hover, and lets go when the pointer leaves', async () => {
    const { actions } = await open()
    const item = panel().getAllByRole('listitem')[1] as HTMLElement
    await userEvent.hover(item)
    expect(actions.onPreviewPin).not.toHaveBeenCalledWith('INF351-03P')
    await waitFor(() => expect(actions.onPreviewPin).toHaveBeenCalledWith('INF351-03P'))
    await userEvent.unhover(item)
    await waitFor(() => expect(actions.onPreviewPin).toHaveBeenLastCalledWith(null))
  })

  it('previews on keyboard focus too', async () => {
    const { actions } = await open()
    panel().getByRole('button', { name: 'Посмотреть секцию INF351-03P на сетке' }).focus()
    await waitFor(() => expect(actions.onPreviewPin).toHaveBeenCalledWith('INF351-03P'))
  })

  it('does not ask for every option a pointer only crosses', async () => {
    const { actions } = await open()
    const [first, second] = panel().getAllByRole('listitem') as HTMLElement[]
    await userEvent.hover(first as HTMLElement)
    await userEvent.hover(second as HTMLElement)
    await waitFor(() => expect(actions.onPreviewPin).toHaveBeenCalledWith('INF351-03P'))
    expect(actions.onPreviewPin).not.toHaveBeenCalledWith('INF351-02P')
  })

  it('stops previewing when the panel closes, and when the section is pinned', async () => {
    const { actions } = await open()
    await userEvent.click(panel().getByRole('button', { name: 'Закрыть' }))
    expect(actions.onPreviewPin).toHaveBeenLastCalledWith(null)

    await userEvent.click(screen.getByRole('button', PRACTICE))
    await userEvent.click(panel().getByRole('button', PIN))
    expect(actions.onOp).toHaveBeenCalledWith({ op: 'pin', section_id: 'INF351-03P' })
    expect(actions.onPreviewPin).toHaveBeenLastCalledWith(null)
  })

  it('has no preview for a section that is already pinned', async () => {
    renderPane('midway', {
      sections: {
        INF351: { status: 'ready', data: { ...COURSE_SECTIONS.INF351, pins: ['INF351-03P'] } },
      },
    })
    await userEvent.click(screen.getByRole('button', PRACTICE))
    expect(
      panel().queryByRole('button', { name: 'Посмотреть секцию INF351-03P на сетке' }),
    ).toBeNull()
  })
})

describe('the summary under the options', () => {
  it('announces politely, and says it is working while the answer is on its way', async () => {
    await open({ preview: preview({ status: 'loading' }) })
    const live = panel().getByText('Считаю, как встанет секция…').closest('[aria-live]')
    expect(live).toHaveAttribute('aria-live', 'polite')
    expect(panel().getByRole('button', PIN)).not.toHaveAttribute('aria-disabled')
  })

  it('says it could not preview, and asks again on retry', async () => {
    const { actions } = await open({ preview: preview({ status: 'error' }) })
    expect(panel().getByRole('alert')).toHaveTextContent('Не удалось посмотреть расписание')
    await userEvent.click(panel().getByRole('button', { name: 'Повторить' }))
    expect(actions.onPreviewPin).toHaveBeenCalledWith('INF351-03P')
  })

  it('compares the timetable now and after, and says what moves', async () => {
    await open({ preview: preview({ status: 'ready', data: PIN_PREVIEW }) })
    const live = panel().getByText('Если закрепить INF351-03P').closest('[aria-live]')
    expect(live).toHaveTextContent('Сейчас: окон: 1 · 10:30–15:20. Станет: окон: 0 · 10:30–17:20')
    expect(live).toHaveTextContent('INF351, практика: с ср 13:30 на чт 15:30')
    expect(live).toHaveTextContent('MAT271, практика: с чт 13:30 на пт 13:30')
    expect(panel().getByRole('button', PIN)).toBeEnabled()
  })

  it('words the same answer in English', async () => {
    await open({
      language: 'en',
      preview: preview({ status: 'ready', data: PIN_PREVIEW }),
    })
    expect(screen.getByText('INF351 practice moves from Wed 13:30 to Thu 15:30')).toBeVisible()
    expect(screen.getByText('MAT271 practice moves from Thu 13:30 to Fri 13:30')).toBeVisible()
  })

  it('says when the timetable would stay as it is', async () => {
    const same = result({ view: MIDWAY, results: [op({ status: 'unchanged' })] })
    await open({ preview: preview({ status: 'ready', data: same }, 'INF351-02P') })
    expect(panel().getByText('Расписание не изменится')).toBeInTheDocument()
  })

  it('gives the reason in words and disables Закрепить when the server rejects the pin', async () => {
    const rejected = result({
      results: [op({ status: 'rejected', reason: 'not_a_bundle', message: 'bundle' })],
    })
    await open({ preview: preview({ status: 'ready', data: rejected }) })
    expect(panel().getByText('Закрепить нельзя')).toBeInTheDocument()
    expect(panel().getByText('портал не принимает такую комбинацию секций')).toBeInTheDocument()
    const pin = panel().getByRole('button', PIN)
    expect(pin).toHaveAttribute('aria-disabled', 'true')
    pin.focus()
    expect(pin).toHaveFocus()
    expect(pin).toHaveAccessibleDescription(/портал не принимает такую комбинацию секций/)
    expect(panel().getByRole('button', { name: 'Закрепить секцию INF351-02P' })).toBeEnabled()
  })

  it('disables Закрепить when the plan would get a course that does not fit', async () => {
    const view: PlanView = {
      ...PIN_PREVIEW.view,
      unplaced: [{ code: 'MAT271', reason: 'conflict', filters: [], conflicts_with: ['INF351'] }],
    }
    const { actions } = await open({
      preview: preview({ status: 'ready', data: result({ view }) }),
    })
    expect(
      panel().getByText('MAT271 не встанет в расписание: не находится места без пересечений'),
    ).toBeInTheDocument()
    await userEvent.click(panel().getByRole('button', PIN))
    expect(panel().getByRole('button', PIN)).toHaveAttribute('aria-disabled', 'true')
    expect(actions.onOp).not.toHaveBeenCalled()
  })

  it('disables Закрепить when the pinned section clashes or is full', async () => {
    const view: PlanView = {
      ...PIN_PREVIEW.view,
      issues: [
        { code: 'timetable_conflict', severity: 'blocking', ref: 'INF351', message: 'clash' },
        { code: 'pinned_full', severity: 'warning', ref: 'INF351-03P', message: 'full' },
      ],
    }
    await open({ preview: preview({ status: 'ready', data: result({ view }) }) })
    expect(panel().getByText('пересечение в расписании: INF351')).toBeInTheDocument()
    expect(panel().getByText('закреплённая секция заполнилась: INF351-03P')).toBeInTheDocument()
    expect(panel().getByRole('button', PIN)).toHaveAttribute('aria-disabled', 'true')
  })

  it('does not blame the pin for a problem the plan already has', async () => {
    const issue = { code: 'timetable_conflict' as const, severity: 'blocking' as const, ref: 'X' }
    const issues = [{ ...issue, message: '' }]
    const answer = result({ view: { ...PIN_PREVIEW.view, issues } })
    await open({ preview: preview({ status: 'ready', data: answer }) }, { issues })
    expect(panel().getByRole('button', PIN)).toBeEnabled()
  })
})

describe('the grid with a preview', () => {
  const ghost =
    'INF351 practice, Thursday 15:30–17:20, room B-110, предпросмотр: секция встанет сюда'

  it('shows the ghost, what moves and what leaves, none of them clickable', async () => {
    await open({ preview: preview({ status: 'ready', data: PIN_PREVIEW }) })
    expect(screen.getByRole('group', { name: ghost })).toHaveTextContent('превью')
    expect(
      screen.getByRole('group', {
        name: 'MAT271 practice, Friday 13:30–15:20, room A-108, сдвинется при закреплении',
      }),
    ).toHaveTextContent('сдвиг')
    expect(
      screen.getByRole('group', {
        name: 'INF351 practice, Wednesday 13:30–15:20, room B-204, уйдёт отсюда при закреплении',
      }),
    ).toHaveTextContent('уйдёт')
    expect(screen.queryByRole('button', { name: /room B-110/ })).toBeNull()
    // The lecture stays where it is, and stays pickable.
    expect(
      screen.getByRole('button', { name: 'INF351 lecture, Monday 10:30–12:20, room C-201' }),
    ).toBeInTheDocument()
  })

  it('draws the phone grid the same way', async () => {
    await open({ compact: true, preview: preview({ status: 'ready', data: PIN_PREVIEW }) })
    expect(screen.getByRole('group', { name: ghost })).toHaveTextContent('превью')
  })

  it.each([false, true])('shows both sides of a same-slot replacement (compact: %s)', async (compact) => {
    const { timetable } = PIN_PREVIEW.view
    if (!timetable) throw new Error('Expected a timetable in the pin preview fixture')
    const sameSlot = result({
      view: {
        ...PIN_PREVIEW.view,
        timetable: {
          ...timetable,
          meetings: timetable.meetings.map((m) =>
            m.section_id === 'INF351-03P'
              ? { ...m, weekday: 'wed', start: '13:30', end: '15:20' }
              : m,
          ),
        },
      },
    })
    await open({ compact, preview: preview({ status: 'ready', data: sameSlot }) })
    const gone = screen.getByRole('group', { name: /room B-204, уйдёт отсюда/ })
    const incoming = screen.getByRole('group', { name: /room B-110, предпросмотр/ })
    expect(gone).toHaveClass('line-through', 'opacity-40')
    expect(gone).toHaveStyle({ left: '0%', width: '50%' })
    expect(incoming).toHaveStyle({ left: '50%', width: '50%' })
  })

  it('leaves the grid as it is while the preview loads or fails', async () => {
    await open({ preview: preview({ status: 'loading' }) })
    expect(screen.getByRole('button', PRACTICE)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: ghost })).toBeNull()
  })
})

describe('what counts as a problem the pin brings', () => {
  const issue = (code: 'timetable_conflict' | 'section_full' | 'pinned_full', ref: string) => ({
    code,
    severity: 'warning' as const,
    ref,
    message: '',
  })
  const answer = (issues: ReturnType<typeof issue>[]) =>
    preview({ status: 'ready', data: result({ view: { ...PIN_PREVIEW.view, issues } }) })

  it('is not fooled by the server naming a full section pinned once it is previewed', async () => {
    await open(
      { preview: answer([issue('pinned_full', 'INF351-02P')]) },
      { issues: [issue('section_full', 'INF351-02P')] },
    )
    expect(panel().getByRole('button', PIN)).not.toHaveAttribute('aria-disabled')
  })

  it('does not blame the pin when the rebuild swaps one full section for another', async () => {
    await open(
      { preview: answer([issue('section_full', 'MAT271-02P')]) },
      { issues: [issue('section_full', 'MAT271-01P')] },
    )
    expect(panel().getByRole('button', PIN)).not.toHaveAttribute('aria-disabled')
  })

  it('does not blame the pin when a clash only changes sides (A to A2 still against F)', async () => {
    await open(
      { preview: answer([issue('timetable_conflict', 'INF361-02P')]) },
      { issues: [issue('timetable_conflict', 'INF361-01P')] },
    )
    expect(panel().getByRole('button', PIN)).not.toHaveAttribute('aria-disabled')
  })

  it('blames the pin when it adds a clash or a full section to the ones already there', async () => {
    await open(
      {
        preview: answer([
          issue('timetable_conflict', 'INF361-01P'),
          issue('timetable_conflict', 'INF351-03P'),
        ]),
      },
      { issues: [issue('timetable_conflict', 'INF361-01P')] },
    )
    expect(panel().getByRole('button', PIN)).toHaveAttribute('aria-disabled', 'true')
    expect(panel().getByText('пересечение в расписании: INF351-03P')).toBeInTheDocument()
  })
})
